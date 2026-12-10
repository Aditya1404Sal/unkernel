// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's releases. A release is one phone build (its kernel build, the image the guest sees, the GL renderer),
// frozen at its own path (/v7/, later /v8/ ...) so that its saved phones keep running; wasmdroid.dev/ shows the latest.
// The site's list (/releases.json: id, path, date, build, change lines; latest last) is written when the site is
// assembled, from what each build says of itself: vite.config.ts writes this page's release (RELEASE, RELEASE_CHANGES,
// the path it is built for and servedBuild) beside the page. A visit with a saved phone (saveChoice) continues it when
// its build is this page's, whatever release it names; else it offers the kept release that runs that build (the
// update card), or says that none does. No runtime imports: vite.config.ts imports this file.

import type { SaveManifest, Served } from "./android-manifest.ts";

/** This page's release, which a saved phone's manifest names (SaveManifest.release). */
export const RELEASE = "v7";

/** What this release brings, in plain words: the update card of a later page's visit with an older save shows them. */
export const RELEASE_CHANGES: readonly string[] = [
	"Save your phone in this browser and continue it later.",
	"Download your phone as one file and load it on another computer.",
	"Install app bundles (.apks, .xapk and .apkm files), not only .apk files.",
	"Share your phone with someone on a call, browser to browser.",
];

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
	changes: string[];
}

/** What a visit with a saved phone offers: continue it here, the update card (`old` runs it, `latest` is the site's newest), or that no kept release runs it. */
export type SaveChoice = { kind: "continue" } | { kind: "update"; old: Release; latest: Release } | { kind: "gone"; old: string };

/** The build a page serves, as a save of it records (android-gpu.ts savePhone, saveBuildMismatch's four facts). */
export function servedBuild(s: { kernel: { buildId: string }; distro: { imageSha256: string }; gl: { virgl: { sha256: string }; glue: { sha256: string } } }): ReleaseBuild {
	return { kernel: s.kernel.buildId, image: s.distro.imageSha256, virgl: s.gl.virgl.sha256, glue: s.gl.glue.sha256 };
}

const sameBuild = (a: ReleaseBuild, b: ReleaseBuild) => a.kernel === b.kernel && a.image === b.image && a.virgl === b.virgl && a.glue === b.glue;

/** A save's release id as the page shows it: a loaded file's is untrusted, so word characters, dots and dashes only, at most 32. */
export function releaseName(raw: string): string {
	return raw.replace(/[^\w.-]/g, "").slice(0, 32) || "an older release";
}

/**
 * What to offer for the saved phone `m` on a page that serves `served`, given the site's kept `releases` (latest last):
 * continue when its build is this page's (whatever release it names: a page-only fix keeps the build); else the update card with the kept release
 * of its build (the one it names, else the newest of them) and the latest; else gone, with the release it names.
 */
export function saveChoice(m: SaveManifest, served: Served, releases: Release[]): SaveChoice {
	if (sameBuild(m.build, servedBuild(served))) return { kind: "continue" };
	const runs = releases.filter((r) => sameBuild(r.build, m.build));
	const old = runs.find((r) => r.id === m.release) ?? runs.at(-1);
	const latest = releases.at(-1);
	return old && latest ? { kind: "update", old, latest } : { kind: "gone", old: releaseName(m.release) };
}

/**
 * Another release's page (`path`, /<id>/) with this visit's query (`search`, location.search: ?wisp=, ?cpus= and the
 * like), so that the visitor's choices go with them.
 */
export const releaseHref = (path: string, search: string) => `${path}${search && search !== "?" ? search : ""}`;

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
		if (!Array.isArray(r.changes) || !r.changes.every((c: unknown) => typeof c === "string")) bad(`${r.id} has no change lines`);
		return { id: r.id, path: r.path, date: r.date, build: { kernel: b.kernel, image: b.image, virgl: b.virgl, glue: b.glue }, changes: [...r.changes] };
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
