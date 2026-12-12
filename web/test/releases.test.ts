// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The site's releases (src/releases.ts): what a visit does with a saved phone (saveChoice), the releases list as the
// page reads it (parseReleases, fetchReleases), and the build facts a release names (servedBuild).
//
//   node --test web/test/releases.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { saveBuildMismatch, type Served } from "../src/android-manifest.ts";
import { RELEASE, RELEASES_URL, RELEASE_CHANGES, fetchReleases, parseReleases, releaseHref, releaseName, saveChoice, servedBuild, type Release } from "../src/releases.ts";
import { saveManifest } from "./save-manifest.ts";

const sha = (c: string) => c.repeat(64);

/** What this page serves: the build of saveManifest()'s save. */
function served(): Served {
	return {
		kernel: { url: "/v7/_android/unkernel.wasm", size: 5, sha256: sha("f"), buildId: "6d76af28e3c0" },
		distro: { url: "/files/distros/android-0123456789abcdef.erofs", size: 6, sha256: sha("9"), imageSha256: sha("a"), imageId: null, front: null, pieces: [], remap: null, trace: false },
		gl: { virgl: { file: "virgl.wasm", size: 7, sha256: sha("1") }, glue: { file: "virgl.mjs", sha256: sha("2") } },
	};
}

const OLD_BUILD = { kernel: "0badc0ffee00", image: sha("b"), virgl: sha("3"), glue: sha("4") };
const release = (id: string, build: Release["build"], over: Partial<Release> = {}): Release =>
	({ id, path: `/${id}/`, date: "2026-12-09", build, changes: [`${id} changes.`], ...over });

test("saveChoice", () => {
	const s = served();
	const v6 = release("v6", OLD_BUILD), v7 = release("v7", servedBuild(s));
	// This page's build continues, whatever release the save names (a page-only fix keeps the build).
	for (const id of ["v7", "v6"]) assert.deepEqual(saveChoice(saveManifest({ release: id }), s, [v6, v7]), { kind: "continue" }, id);
	assert.deepEqual(saveChoice(saveManifest({ release: "v6" }), s, []), { kind: "continue" }, "no list needed");
	// Another build that a kept release runs: the update card, with that release and the latest (the list's last).
	const other = saveManifest({ release: "v6", build: OLD_BUILD });
	assert.deepEqual(saveChoice(other, s, [v6, v7]), { kind: "update", old: v6, latest: v7 });
	// Another build that no kept release runs: gone, with the save's release id.
	assert.deepEqual(saveChoice(other, s, [v7]), { kind: "gone", old: "v6" });
	assert.deepEqual(saveChoice(other, s, []), { kind: "gone", old: "v6" });
});

test("saveChoice: a build counts only when all four facts match, and the save's own release wins among kept ones of its build", () => {
	const s = served(), v7 = release("v7", servedBuild(s));
	for (const k of ["kernel", "image", "virgl", "glue"] as const) {
		const build = { ...servedBuild(s), [k]: k === "kernel" ? "1234" : sha("5") };
		const m = saveManifest({ release: "v7", build });
		assert.deepEqual(saveChoice(m, s, [v7]), { kind: "gone", old: "v7" }, k);
	}
	// Two kept releases of the same build (a page release): the save's own, else the newest of them.
	const a = release("v8", OLD_BUILD), b = release("v9", OLD_BUILD), v10 = release("v10", servedBuild(s));
	assert.deepEqual(saveChoice(saveManifest({ release: "v8", build: OLD_BUILD }), s, [a, b, v10]), { kind: "update", old: a, latest: v10 });
	assert.deepEqual(saveChoice(saveManifest({ release: "v1", build: OLD_BUILD }), s, [a, b, v10]), { kind: "update", old: b, latest: v10 });
	// On an older page, a save of the newest release: it is both the old and the latest.
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: servedBuild(s) }), { ...s, kernel: { ...s.kernel, buildId: "77" } }, [v7, v10]),
		{ kind: "update", old: v10, latest: v10 });
});

test("saveChoice agrees with saveBuildMismatch, and servedBuild is what a save records", () => {
	const s = served();
	assert.deepEqual(servedBuild(s), { kernel: "6d76af28e3c0", image: sha("a"), virgl: sha("1"), glue: sha("2") }, "the image the guest sees, not the served file");
	assert.deepEqual(servedBuild(s), saveManifest().build);
	for (const build of [saveManifest().build, OLD_BUILD, { ...OLD_BUILD, kernel: "6d76af28e3c0" }]) {
		const m = saveManifest({ build });
		assert.equal(saveChoice(m, s, []).kind === "continue", saveBuildMismatch(m, s) === null, JSON.stringify(build));
	}
});

test("saveChoice: a gone save's release id is shown cleaned (a loaded file's is untrusted)", () => {
	const m = (r: string) => saveManifest({ release: r, build: OLD_BUILD });
	assert.deepEqual(saveChoice(m("<b>v5</b>"), served(), []), { kind: "gone", old: "bv5b" });
	assert.equal(releaseName("v6"), "v6");
	assert.equal(releaseName("7.0.0-rc_1"), "7.0.0-rc_1");
	assert.equal(releaseName("x".repeat(40)), "x".repeat(32));
	assert.equal(releaseName("<>"), "an older release");
});

test("parseReleases: the site's list, latest last; a list or entry out of shape is refused", () => {
	const v7 = release("v7", servedBuild(served()), { changes: ["Save your phone in this browser and continue it later.", "Download your phone as one file."] });
	assert.deepEqual(parseReleases([v7]), [v7]);
	assert.deepEqual(parseReleases([]), []);
	const bad: [string, unknown][] = [
		["not a list", { v7 }],
		["no id", [{ ...v7, id: undefined }]],
		["an id with a slash", [{ ...v7, id: "v7/x" }]],
		["a path off the site", [{ ...v7, path: "https://evil.example/v7/" }]],
		["a path of two folders", [{ ...v7, path: "/a/v7/" }]],
		["a protocol-relative path", [{ ...v7, path: "//evil.example/" }]],
		["no date", [{ ...v7, date: 7 }]],
		["no kernel build id", [{ ...v7, build: { ...v7.build, kernel: "" } }]],
		["a short image hash", [{ ...v7, build: { ...v7.build, image: "abc" } }]],
		["changes not strings", [{ ...v7, changes: [1] }]],
		["an id twice", [v7, v7]],
	];
	for (const [what, list] of bad) assert.throws(() => parseReleases(list), /the releases list/, what);
});

test("fetchReleases: /releases.json, not cached by the browser; a failed or wrong answer rejects", async () => {
	const v7 = release("v7", servedBuild(served()));
	const calls: [string, RequestInit | undefined][] = [];
	const answer = (r: Response) => async (url: string | URL | Request, init?: RequestInit) => { calls.push([String(url), init]); return r; };
	assert.equal(RELEASES_URL, "/releases.json");
	assert.deepEqual(await fetchReleases(answer(Response.json([v7]))), [v7]);
	assert.equal(calls[0]![0], "/releases.json");
	assert.equal(calls[0]![1]?.cache, "no-cache");
	await assert.rejects(fetchReleases(answer(new Response("not found", { status: 404 }))), /404/);
	await assert.rejects(fetchReleases(answer(new Response("<!doctype html>", { headers: { "content-type": "text/html" } }))), /JSON/);
	await assert.rejects(fetchReleases(answer(Response.json({ v7 }))), /the releases list/);
	await assert.rejects(fetchReleases(async () => { throw new TypeError("Failed to fetch"); }), /Failed to fetch/);
});

test("this page is release v7", () => {
	assert.equal(RELEASE, "v7");
});

test("releaseHref: a release's page keeps the visit's query, never a bare question mark", () => {
	assert.equal(releaseHref("/v6/", ""), "/v6/");
	assert.equal(releaseHref("/v6/", "?"), "/v6/");
	assert.equal(releaseHref("/v6/", "?gpu=0&cpus=4"), "/v6/?gpu=0&cpus=4");
});

test("RELEASE_CHANGES: what v7 brings, in plain words", () => {
	assert.deepEqual(RELEASE_CHANGES, [
		"Save your phone in this browser and continue it later.",
		"Download your phone as one file and load it on another computer.",
		"Install app bundles (.apks, .xapk and .apkm files), not only .apk files.",
		"Share your phone with someone on a call, browser to browser.",
	]);
});
