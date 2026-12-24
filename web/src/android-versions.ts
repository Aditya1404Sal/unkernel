// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Android versions wasmdroid serves: each one's LineageOS, browser names (17 keeps v9's) and site paths, and the
// version a visit runs (versionOf). Data and pure functions with type imports only, so no import cycle can form.

import type { CpuCount, Disk } from "./android-manifest.ts";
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
	/** The sets it has, by screen size and CPU count (and kind). */
	saved: readonly SetId[];
	/** The set a switch to it starts at where the stored choices have none (defaultPick). */
	defaultSet: SetId;
	/** Its lite phone's set manifest; null where it has none (a lite phone boots fresh). */
	liteSet: string | null;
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
		sets: "/lineage/v12/15/sets.json",
		gpu: "/lineage/v12/15/gpu.json",
		set: { "480": "/lineage/v12/15/480/set.json", "720": "/lineage/v12/15/720/set.json", "1080": null, "1440": "/lineage/v12/15/1440/set.json" },
		saved: ["1440-4", "720-4", "480-4"],
		defaultSet: "1440-4",
		liteSet: null,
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
		sets: "/lineage/v12/16/sets.json",
		gpu: "/lineage/v12/16/gpu.json",
		set: { "480": "/lineage/v12/16/480/set.json", "720": "/lineage/v12/16/720/set.json", "1080": null, "1440": "/lineage/v12/16/1440/set.json" },
		saved: ["1440-4", "720-4", "480-4"],
		defaultSet: "1440-4",
		liteSet: null,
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
		sets: "/lineage/v12/17/sets.json",
		gpu: "/lineage/v12/17/gpu.json",
		set: { "480": "/lineage/v12/17/480/set.json", "720": "/lineage/v12/17/720/set.json", "1080": "/lineage/v12/17/1080/set.json", "1440": "/lineage/v12/17/1440/set.json" },
		saved: ["1080-4", "1080-8", "1440-4", "1440-8", "720-4", "480-4", "480-4-lite"],
		defaultSet: "1080-4",
		liteSet: "/lineage/v12/17/480-lite/set.json",
		signIn: true,
	},
};

/** The Screen and CPU choices of a version's default set: 15's and 16's 1440p, 17's 1080p, each with 4 CPUs. */
export function defaultPick(v: AndroidVersion, table: Record<AndroidVersion, VersionFacts> = VERSIONS): { res: Res; cpus: CpuCount } {
	const [res, cpus] = table[v].defaultSet.split("-") as [Res, string];
	return { res, cpus: Number(cpus) as CpuCount };
}

/**
 * The Screen and CPU choices a switch to version `v` stores (pickAndroid, switchSet): none (null: they stand) where
 * the version has a set of the stored ones (`at`, as a visit reads them), else its default set's (defaultPick).
 */
export const switchPick = (v: AndroidVersion, at: { res: Res; cpus: CpuCount }, table: Record<AndroidVersion, VersionFacts> = VERSIONS) =>
	((table[v].saved as readonly string[]).includes(`${at.res}-${at.cpus}`) ? null : defaultPick(v, table));

/**
 * The Screen and CPU choices a visit by link (`linked`: a served ?android=) stores before it starts: its version's
 * default set's (defaultPick), where this browser has stored neither choice (`stored`); else null, and the stored ones stand.
 */
export const linkChoices = (v: AndroidVersion, linked: boolean, stored: { res: string | null; cpus: string | null }, table: Record<AndroidVersion, VersionFacts> = VERSIONS) =>
	(linked && stored.res === null && stored.cpus === null ? defaultPick(v, table) : null);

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
