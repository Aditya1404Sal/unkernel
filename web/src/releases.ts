// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's releases. A release is one phone build (its kernel build, the image the guest sees, the GL renderer,
// and the guest memory its phones run), frozen at its own path (/v7/, /v9/ ...) so that its saved phones keep running;
// wasmdroid.dev/ shows the latest. The site's list (/releases.json: id, path, date, build, memory, change lines; latest
// last) is written when the site is assembled, from what each build says of itself: vite.config.ts writes this page's
// release (RELEASE, RELEASE_CHANGES, RELEASE_MEMORY_MIB, the path it is built for and servedBuild) beside the page. A
// visit with a saved phone (saveChoice) continues it when its build and memory are this page's, whatever release it
// names; else it offers the kept release that runs that build and memory (the update card), or says that none does.
// A release serves 17 (`build`) and may serve 15 and 16 beside it, which differ from 17's build by the image (`images`).
// No runtime imports: vite.config.ts imports this file.

import type { AndroidPage, SaveManifest } from "./android-manifest.ts";
import type { AndroidVersion, OtherVersion } from "./android-versions.ts";

/** This page's release, which a saved phone's manifest names (SaveManifest.release). */
export const RELEASE = "v10";

/** What this release brings, in plain words: the update card of a later page's visit with an older save shows them. */
export const RELEASE_CHANGES: readonly string[] = [
	"Choose Android 15, 16 or 17 before Start.",
	"Each Android version keeps its own saved phone in this browser.",
];

/** The guest memory this release's phones run (android-manifest.ts GUEST_MEMORY_MIB): part of its build, as a save's memoryMiB. */
export const RELEASE_MEMORY_MIB = 2048;
/** A kept release's memory when /releases.json names none: the releases listed before memory joined the build ran 2048 MiB. */
const UNLISTED_MEMORY_MIB = 2048;

/** The site's list of kept releases (static, beside the latest page's index.html). */
export const RELEASES_URL = "/releases.json";

/** A phone build, as a save records it (SaveManifest.build): the kernel build id, then the SHA-256s of the image the guest sees and of the GL renderer's files. */
export type ReleaseBuild = SaveManifest["build"];

/** A kept release, as /releases.json lists it. */
export interface Release {
	id: string;
	/** Its page's folder on the site: `/<id>/`. */
	path: string;
	/** The day it was first deployed (YYYY-MM-DD). */
	date: string;
	build: ReleaseBuild;
	/** The image the guest sees of each version it serves beside 17 ({} for 17 alone): its build is 17's but for that. */
	images: Partial<Record<OtherVersion, string>>;
	/** The guest memory its phones run, in MiB (a save's memoryMiB). */
	memoryMiB: number;
	changes: string[];
}

/** The versions Release.images may name (android-versions.ts's but 17; no runtime imports here). */
const IMAGE_VERSIONS: readonly OtherVersion[] = ["15", "16"];

/** The build of each version a page or a release serves. */
export type PageBuilds = Partial<Record<AndroidVersion, ReleaseBuild>>;

/** What a visit with a saved phone offers: continue it here, the update card (`old` runs it, `latest` is the site's newest), or that no kept release runs it; `android` is the save's version. */
export type SaveChoice = { kind: "continue"; android: AndroidVersion } | { kind: "update"; old: Release; latest: Release; android: AndroidVersion } | { kind: "gone"; old: string };

/** The build a page serves, as a save of it records (android-gpu.ts savePhone, saveBuildMismatch's four facts). */
export function servedBuild(s: { kernel: { buildId: string }; distro: { imageSha256: string }; gl: { virgl: { sha256: string }; glue: { sha256: string } } }): ReleaseBuild {
	return { kernel: s.kernel.buildId, image: s.distro.imageSha256, virgl: s.gl.virgl.sha256, glue: s.gl.glue.sha256 };
}

const sameBuild = (a: ReleaseBuild, b: ReleaseBuild) => a.kernel === b.kernel && a.image === b.image && a.virgl === b.virgl && a.glue === b.glue;

/** 17's build `b`, and each other version's: `b` with its image. */
function withImages(b: ReleaseBuild, images: Partial<Record<OtherVersion, string>>): PageBuilds {
	const builds: PageBuilds = { "17": b };
	for (const v of IMAGE_VERSIONS) if (images[v]) builds[v] = { ...b, image: images[v] };
	return builds;
}

/** The builds a kept release serves. */
export const releaseBuilds = (r: Release): PageBuilds => withImages(r.build, r.images);

/** The builds this page serves (the image the guest sees of each version, imageSha256). */
export const pageBuilds = (page: AndroidPage): PageBuilds =>
	withImages(servedBuild(page), Object.fromEntries(Object.entries(page.versions).map(([v, d]) => [v, d.imageSha256])));

/** The version whose build `b` is, all four facts, else null. */
export const versionOfImage = (builds: PageBuilds, b: ReleaseBuild): AndroidVersion | null =>
	(Object.keys(builds) as AndroidVersion[]).find((v) => sameBuild(builds[v]!, b)) ?? null;

/** A save's release id as the page shows it: a loaded file's is untrusted, so word characters, dots and dashes only, at most 32. */
export function releaseName(raw: string): string {
	return raw.replace(/[^\w.-]/g, "").slice(0, 32) || "an older release";
}

/**
 * What to offer for the saved phone `m` on a page that serves `builds` with `memoryMiB` of guest memory, given the site's
 * kept `releases` (latest last): continue when its build is one of this page's and its memory this page's (whatever
 * release it names: a page-only fix keeps both); else the update card with the kept release of its build and memory
 * (the one it names, else the newest of them) and the latest; else gone, with the release it names.
 */
export function saveChoice(m: SaveManifest, builds: PageBuilds, releases: Release[], memoryMiB: number): SaveChoice {
	const here = versionOfImage(builds, m.build);
	if (here && m.memoryMiB === memoryMiB) return { kind: "continue", android: here };
	const runs = releases.filter((r) => versionOfImage(releaseBuilds(r), m.build) && r.memoryMiB === m.memoryMiB);
	const old = runs.find((r) => r.id === m.release) ?? runs.at(-1);
	const latest = releases.at(-1);
	return old && latest ? { kind: "update", old, latest, android: versionOfImage(releaseBuilds(old), m.build)! } : { kind: "gone", old: releaseName(m.release) };
}

/**
 * Another release's page (`path`, /<id>/) with this visit's query (`search`, location.search: ?wisp=, ?cpus= and the
 * like, kept as written, but for the parameters `drop` names) and `android=` set to the version it opens.
 */
export function releaseHref(path: string, search: string, android: AndroidVersion, drop: readonly string[] = []): string {
	const kept = search.replace(/^\?/, "").split("&").filter((p) => {
		const q = new URLSearchParams(p);
		return p && !q.has("android") && !drop.some((k) => q.has(k));
	});
	return `${path}?${[...kept, `android=${android}`].join("&")}`;
}

/** Whether this page sends the visit to the latest release: it has no phone of this build and memory, no share link and no file to load. */
export const leavesForLatest = (o: { mine: boolean; share: boolean; load: boolean }): boolean => !o.mine && !o.share && !o.load;

/** The version this page hops to once when the address names none and this page has no phone of the visit's version: the first of the versions with a phone of this release (`saves`), else null. */
export const hopVersion = (o: { android: string | null; mine: boolean; share: boolean; saves: readonly AndroidVersion[] }): AndroidVersion | null =>
	(o.android === null && !o.mine && !o.share ? o.saves[0] ?? null : null);

/** Whether a start that begins a new phone (how: autoStart's answer; `fresh`: ?fresh=1) goes to the latest release: a share's receive stays. */
export const newGoesToLatest = (o: { how: string; fresh: boolean; share: boolean }): boolean => !o.share && (o.how === "new" || o.fresh);

/** Whether a version switch prefetches version `v`'s set: only where this release has a phone of `v` (else its page leaves for the latest release). */
export const prefetchWanted = (v: AndroidVersion, saves: readonly AndroidVersion[]): boolean => saves.includes(v);

const HEX64 = /^[0-9a-f]{64}$/;

/** /releases.json as the page reads it; throws "the releases list ..." when it or an entry is out of shape. */
export function parseReleases(json: unknown): Release[] {
	const bad = (why: string): never => { throw new Error(`the releases list is refused: ${why}`); };
	if (!Array.isArray(json)) return bad("it is not a list");
	const ids = new Set<string>();
	return json.map((r: any, i): Release => {
		if (typeof r !== "object" || r === null) return bad(`entry ${i} is not an object`);
		if (typeof r.id !== "string" || !/^[\w.-]{1,32}$/.test(r.id)) bad(`entry ${i} has no id`);
		if (ids.has(r.id)) bad(`${r.id} is listed twice`);
		ids.add(r.id);
		// A folder of this site's own: never another origin, so a press goes nowhere else.
		if (typeof r.path !== "string" || !/^\/[\w.-]+\/$/.test(r.path)) bad(`${r.id} has no path of this site`);
		if (typeof r.date !== "string") bad(`${r.id} has no date`);
		const b = r.build;
		if (typeof b !== "object" || b === null || typeof b.kernel !== "string" || !/^[0-9a-f]+$/.test(b.kernel)) bad(`${r.id} has no kernel build id`);
		for (const k of ["image", "virgl", "glue"]) if (!HEX64.test(String(b[k]))) bad(`${r.id} has no SHA-256 for its ${k}`);
		const memoryMiB = r.memoryMiB === undefined ? UNLISTED_MEMORY_MIB : r.memoryMiB;
		if (!Number.isSafeInteger(memoryMiB) || memoryMiB <= 0) bad(`${r.id} names a memory (${JSON.stringify(r.memoryMiB)}) that is not a whole number of MiB`);
		if (!Array.isArray(r.changes) || !r.changes.every((c: unknown) => typeof c === "string")) bad(`${r.id} has no change lines`);
		const images = r.images === undefined ? {} : r.images;
		if (typeof images !== "object" || images === null || Array.isArray(images)) bad(`${r.id} names images that are not an object`);
		for (const [v, h] of Object.entries(images)) {
			if (!IMAGE_VERSIONS.includes(v as OtherVersion)) bad(`${r.id} names an image of Android ${JSON.stringify(v)}, not 15 or 16`);
			if (typeof h !== "string" || !HEX64.test(h)) bad(`${r.id} has no SHA-256 for its Android ${v} image`);
		}
		return { id: r.id, path: r.path, date: r.date, build: { kernel: b.kernel, image: b.image, virgl: b.virgl, glue: b.glue }, images: { ...images }, memoryMiB, changes: [...r.changes] };
	});
}

/** The site's releases list, fetched past the browser's cache (a deploy changes it), within 10 s; rejects when it cannot be read. */
export async function fetchReleases(get: typeof fetch = fetch): Promise<Release[]> {
	const r = await get(RELEASES_URL, { cache: "no-cache", signal: AbortSignal.timeout(10000) });
	if (!r.ok) throw new Error(`${RELEASES_URL} answered ${r.status}`);
	let json: unknown;
	try {
		json = await r.json();
	} catch {
		throw new Error(`${RELEASES_URL} is not JSON`);
	}
	return parseReleases(json);
}
