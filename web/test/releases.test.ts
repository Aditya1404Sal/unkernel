// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The site's releases (src/releases.ts): what a visit does with a saved phone (saveChoice: its build and its memory),
// the releases list as the page reads it (parseReleases, fetchReleases), and the build facts a release names
// (servedBuild, RELEASE_MEMORY_MIB).
//
//   node --test web/test/releases.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { memoryRefusal, saveBuildMismatch, type Served } from "../src/android-manifest.ts";
import { RELEASE, RELEASES_URL, RELEASE_CHANGES, RELEASE_MEMORY_MIB, fetchReleases, parseReleases, releaseHref, releaseName, saveChoice, servedBuild, type Release } from "../src/releases.ts";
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

/** The memory of saveManifest()'s save, which these pages run unless a test says otherwise. */
const MIB = 64;
const OLD_BUILD = { kernel: "0badc0ffee00", image: sha("b"), virgl: sha("3"), glue: sha("4") };
const release = (id: string, build: Release["build"], over: Partial<Release> = {}): Release =>
	({ id, path: `/${id}/`, date: "2026-12-09", build, memoryMiB: MIB, changes: [`${id} changes.`], ...over });

test("saveChoice", () => {
	const s = served();
	const v6 = release("v6", OLD_BUILD), v7 = release("v7", servedBuild(s));
	// This page's build continues, whatever release the save names (a page-only fix keeps the build).
	for (const id of ["v7", "v6"]) assert.deepEqual(saveChoice(saveManifest({ release: id }), s, [v6, v7], MIB), { kind: "continue" }, id);
	assert.deepEqual(saveChoice(saveManifest({ release: "v6" }), s, [], MIB), { kind: "continue" }, "no list needed");
	// Another build that a kept release runs: the update card, with that release and the latest (the list's last).
	const other = saveManifest({ release: "v6", build: OLD_BUILD });
	assert.deepEqual(saveChoice(other, s, [v6, v7], MIB), { kind: "update", old: v6, latest: v7 });
	// Another build that no kept release runs: gone, with the save's release id.
	assert.deepEqual(saveChoice(other, s, [v7], MIB), { kind: "gone", old: "v6" });
	assert.deepEqual(saveChoice(other, s, [], MIB), { kind: "gone", old: "v6" });
});

test("saveChoice: a build counts only when all four facts match, and the save's own release wins among kept ones of its build", () => {
	const s = served(), v7 = release("v7", servedBuild(s));
	for (const k of ["kernel", "image", "virgl", "glue"] as const) {
		const build = { ...servedBuild(s), [k]: k === "kernel" ? "1234" : sha("5") };
		const m = saveManifest({ release: "v7", build });
		assert.deepEqual(saveChoice(m, s, [v7], MIB), { kind: "gone", old: "v7" }, k);
	}
	// Two kept releases of the same build (a page release): the save's own, else the newest of them.
	const a = release("v8", OLD_BUILD), b = release("v9", OLD_BUILD), v10 = release("v10", servedBuild(s));
	assert.deepEqual(saveChoice(saveManifest({ release: "v8", build: OLD_BUILD }), s, [a, b, v10], MIB), { kind: "update", old: a, latest: v10 });
	assert.deepEqual(saveChoice(saveManifest({ release: "v1", build: OLD_BUILD }), s, [a, b, v10], MIB), { kind: "update", old: b, latest: v10 });
	// On an older page, a save of the newest release: it is both the old and the latest.
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: servedBuild(s) }), { ...s, kernel: { ...s.kernel, buildId: "77" } }, [v7, v10], MIB),
		{ kind: "update", old: v10, latest: v10 });
});

test("saveChoice agrees with the page's gates (saveBuildMismatch, then memoryRefusal), and servedBuild is what a save records", () => {
	const s = served();
	assert.deepEqual(servedBuild(s), { kernel: "6d76af28e3c0", image: sha("a"), virgl: sha("1"), glue: sha("2") }, "the image the guest sees, not the served file");
	assert.deepEqual(servedBuild(s), saveManifest().build);
	for (const build of [saveManifest().build, OLD_BUILD, { ...OLD_BUILD, kernel: "6d76af28e3c0" }]) {
		for (const memoryMiB of [MIB, 2048]) {
			const m = saveManifest({ build, memoryMiB });
			assert.equal(saveChoice(m, s, [], MIB).kind === "continue", (saveBuildMismatch(m, s) ?? memoryRefusal(m, MIB)) === null, JSON.stringify({ build, memoryMiB }));
		}
	}
});

test("saveChoice: same build and memory → continue", () => {
	const s = served();
	for (const mib of [MIB, 1536, 2048]) {
		const m = saveManifest({ release: "v7", memoryMiB: mib });
		assert.deepEqual(saveChoice(m, s, [release("v7", servedBuild(s), { memoryMiB: mib })], mib), { kind: "continue" }, String(mib));
		assert.deepEqual(saveChoice(m, s, [], mib), { kind: "continue" }, `${mib}: no list needed`);
	}
});

test("saveChoice: same build, other memory → update to the kept release of that build and memory", () => {
	const s = served();
	const v7 = release("v7", servedBuild(s), { memoryMiB: 2048 }), v9 = release("v9", servedBuild(s), { memoryMiB: 1536 });
	// A 2048 MiB save on a 1536 MiB page of the same build: the update card to v7, never continue.
	const old = saveManifest({ release: "v7", memoryMiB: 2048 });
	assert.deepEqual(saveChoice(old, s, [v7, v9], 1536), { kind: "update", old: v7, latest: v9 });
	// The release it names does not win against its memory.
	assert.deepEqual(saveChoice(saveManifest({ release: "v9", memoryMiB: 2048 }), s, [v7, v9], 1536), { kind: "update", old: v7, latest: v9 });
	// No kept release of its build and memory: gone.
	assert.deepEqual(saveChoice(old, s, [v9], 1536), { kind: "gone", old: "v7" });
	assert.deepEqual(saveChoice(old, s, [release("v8", OLD_BUILD, { memoryMiB: 2048 }), v9], 1536), { kind: "gone", old: "v7" });
	// On v7's page (2048 MiB) the same save continues.
	assert.deepEqual(saveChoice(old, s, [v7, v9], 2048), { kind: "continue" });
});

test("saveChoice: a gone save's release id is shown cleaned (a loaded file's is untrusted)", () => {
	const m = (r: string) => saveManifest({ release: r, build: OLD_BUILD });
	assert.deepEqual(saveChoice(m("<b>v5</b>"), served(), [], MIB), { kind: "gone", old: "bv5b" });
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

test("parseReleases: a kept entry without memoryMiB reads 2048", () => {
	const { memoryMiB: _, ...v7 } = release("v7", OLD_BUILD);
	const v9 = release("v9", servedBuild(served()), { memoryMiB: 1536 });
	assert.deepEqual(parseReleases([v7, v9]), [{ ...v7, memoryMiB: 2048 }, v9]);
	assert.deepEqual(parseReleases([{ ...v7, memoryMiB: 4096 }])[0]!.memoryMiB, 4096);
});

test("parseReleases refuses a memoryMiB that is not a positive integer", () => {
	const v9 = release("v9", OLD_BUILD);
	for (const memoryMiB of [0, -2048, 1.5, "2048", null, 1e300, [2048]])
		assert.throws(() => parseReleases([{ ...v9, memoryMiB }]), /^Error: the releases list is refused: v9 names a memory .* that is not a whole number of MiB$/, JSON.stringify(memoryMiB));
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

test("this page is release v9, of 2048 MiB phones", () => {
	assert.equal(RELEASE, "v9");
	assert.equal(RELEASE_MEMORY_MIB, 2048);
});

test("releaseHref: a release's page keeps the visit's query, never a bare question mark", () => {
	assert.equal(releaseHref("/v6/", ""), "/v6/");
	assert.equal(releaseHref("/v6/", "?"), "/v6/");
	assert.equal(releaseHref("/v6/", "?gpu=0&cpus=4"), "/v6/?gpu=0&cpus=4");
});

test("RELEASE_CHANGES: what v9 brings, in plain words", () => {
	assert.deepEqual(RELEASE_CHANGES, [
		"A smaller download before your phone starts.",
		"Switching CPUs or screen size downloads much less, and nothing for one this browser already has.",
		"A lighter phone when it is idle.",
	]);
});
