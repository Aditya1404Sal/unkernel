// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Android versions wasmdroid serves: each one's LineageOS, browser names (17 keeps v9's) and site paths, and the
// version a visit runs (versionOf). Data and pure functions with type imports only, so no import cycle can form.

import type { Disk } from "./android-manifest.ts";
import type { SetId } from "./android-sets.ts";
import type { Res } from "./wasmdroid-visit.ts";

export type AndroidVersion = "15" | "16" | "17";
/** The versions, ascending. */
export const ANDROID_VERSIONS: readonly AndroidVersion[] = ["15", "16", "17"];
/** The version of a visit that chose none, of a share link without ?android= and of every save before v10. */
export const DEFAULT_ANDROID = "17" satisfies AndroidVersion;
/** The versions a page serves beside 17, each by its own image (AndroidPage.versions, Release.images). */
export type OtherVersion = Exclude<AndroidVersion, typeof DEFAULT_ANDROID>;

/** The visitor's choice of version (localStorage), written when a visit's ?android= is served. */
export const ANDROID_KEY = "wasmdroid.android";

/** A version's facts and names. */
export interface VersionFacts {
	/** Its LineageOS release and the month of its security patches. */
	lineage: string;
	patch: string;
	/** The jqssun/android-lineage-qemu release its image is built from. */
	build: string;
	/** Its data disk (the IndexedDB store kwdisk:<name>-<version>). */
	disk: Disk;
	/** Its OPFS folders: the saved phone's (saved-phone.ts) and the downloads' (wasmdroid-store.ts). */
	savedDir: string;
	storeDir: string;
	/** Its saved phones' folders (saved-phones.ts): a sibling of savedDir, which older pages remove whole. */
	phonesDir: string;
	/** Its sets index and its saves' GPU facts, on the site. */
	sets: string;
	gpu: string;
	/** Its set manifest per screen size; null where it has none (a fresh boot). */
	set: Record<Res, string | null>;
	/** The sets it has, by screen size and CPU count. */
	saved: readonly SetId[];
	/** Google sign-in works on it. */
	signIn: boolean;
}

// The site assembly finds each file by name, so the paths stay literal.
export const VERSIONS: Record<AndroidVersion, VersionFacts> = {
	"15": {
		lineage: "22.2",
		patch: "October 2025",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2025.10.11",
		disk: { name: "android15", version: "gpu1" },
		savedDir: "wasmdroid-saved-15",
		phonesDir: "wasmdroid-phones-15",
		storeDir: "wasmdroid-15",
		sets: "/lineage/v10/15/sets.json",
		gpu: "/lineage/v10/15/gpu.json",
		set: { "1080": null, "1440": "/lineage/v10/15/1440/set.json" },
		saved: ["1440-4"],
		signIn: true,
	},
	"16": {
		lineage: "23.2",
		patch: "October 2026",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.10.18",
		disk: { name: "android16", version: "gpu1" },
		savedDir: "wasmdroid-saved-16",
		phonesDir: "wasmdroid-phones-16",
		storeDir: "wasmdroid-16",
		sets: "/lineage/v10/16/sets.json",
		gpu: "/lineage/v10/16/gpu.json",
		set: { "1080": null, "1440": "/lineage/v10/16/1440/set.json" },
		saved: ["1440-4"],
		signIn: true,
	},
	"17": {
		lineage: "24",
		patch: "November 2026",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.11.29",
		disk: { name: "android", version: "gpu1" },
		savedDir: "wasmdroid-saved",
		phonesDir: "wasmdroid-phones-17",
		storeDir: "wasmdroid",
		sets: "/lineage/v10/17/sets.json",
		gpu: "/lineage/v10/17/gpu.json",
		set: { "1080": "/lineage/v10/17/1080/set.json", "1440": "/lineage/v10/17/1440/set.json" },
		saved: ["1080-4", "1080-8", "1440-4", "1440-8"],
		signIn: true,
	},
};

/** A version's only set as the Screen and CPU choices it starts at (pickAndroid stores them); null for one with more (17). */
export function oneSet(v: AndroidVersion): { res: Res; cpus: string } | null {
	const sets = VERSIONS[v].saved;
	if (sets.length !== 1) return null;
	const [res, cpus] = sets[0]!.split("-") as [Res, string];
	return { res, cpus };
}

/**
 * The Screen and CPU choices a visit by link (`linked`: a served ?android=) stores before it starts: its version's only
 * set's (oneSet), where this browser has stored neither choice (`stored`); else null, and the stored or default ones stand.
 */
export const linkChoices = (v: AndroidVersion, linked: boolean, stored: { res: string | null; cpus: string | null }) =>
	(linked && stored.res === null && stored.cpus === null ? oneSet(v) : null);

/** A version's one-tab lock (Web Locks): its data disk's store name, so 17's stays kwdisk:android. */
export const lockOf = (v: AndroidVersion) => `kwdisk:${VERSIONS[v].disk.name}`;

/** A fresh boot's minutes per version, where measured (the Screen note says them). */
export const FRESH_BOOT_MIN: Partial<Record<AndroidVersion, number>> = { "15": 1, "16": 1 };

/** An untrusted version (a query's or storage's) as a message shows it: word characters, dots and dashes, at most 16. */
const shown = (s: string) => s.replace(/[^\w.-]/g, "").slice(0, 16);

/** A served ?android= (stored), else 17 for a share link, else a served stored choice, else 17; `why` names one not served. */
export function versionOf(o: { param: string | null; stored: string | null; share: boolean; served: readonly AndroidVersion[] }): { v: AndroidVersion; why: string | null; store: boolean } {
	const serves = (s: string | null): s is AndroidVersion => !!s && o.served.includes(s as AndroidVersion);
	const whys: string[] = [];
	if (o.param) {
		if (serves(o.param)) return { v: o.param, why: null, store: true };
		whys.push(`this page does not serve Android ${shown(o.param)} (?android=${shown(o.param)})`);
	}
	if (!o.share) {
		if (serves(o.stored)) return { v: o.stored, why: whys[0] ?? null, store: false };
		if (o.stored) whys.push(`this page does not serve Android ${shown(o.stored)}, this browser's last choice`);
	}
	return { v: DEFAULT_ANDROID, why: whys.join("; ") || null, store: false };
}
