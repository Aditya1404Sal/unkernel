// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The site's releases (src/releases.ts): what a visit does with a saved phone (saveChoice: its build, its Android version
// and its memory), the releases list as the page reads it (parseReleases, fetchReleases: images per version), and the
// build facts a release names (servedBuild, pageBuilds, releaseBuilds, RELEASE_MEMORY_MIB).
//
//   node --test web/test/releases.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { memoryRefusal, saveBuildMismatch, type AndroidPage, type Served } from "../src/android-manifest.ts";
import { RELEASE, RELEASES_URL, RELEASE_CHANGES, RELEASE_LITE_MEMORY_MIB, RELEASE_MEMORY_MIB, fetchReleases, loadHref, pageBuilds, pageKinds, parseReleases, releaseBuilds, releaseHref, releaseName, saveChoice, servedBuild, versionOfImage, type PageBuilds, type Release } from "../src/releases.ts";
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
	({ id, path: `/${id}/`, date: "2026-12-09", build, images: {}, memoryMiB: MIB, changes: [`${id} changes.`], ...over });
/** The builds of a page that serves 17 alone, as `s`. */
const only17 = (s: Served): PageBuilds => ({ "17": servedBuild(s) });

test("saveChoice", () => {
	const s = served();
	const v6 = release("v6", OLD_BUILD), v7 = release("v7", servedBuild(s));
	// This page's build continues, whatever release the save names (a page-only fix keeps the build).
	for (const id of ["v7", "v6"]) assert.deepEqual(saveChoice(saveManifest({ release: id }), only17(s), [v6, v7], { full: MIB }), { kind: "continue", android: "17" }, id);
	assert.deepEqual(saveChoice(saveManifest({ release: "v6" }), only17(s), [], { full: MIB }), { kind: "continue", android: "17" }, "no list needed");
	// Another build that a kept release runs: the update card, with that release and the latest (the list's last).
	const other = saveManifest({ release: "v6", build: OLD_BUILD });
	assert.deepEqual(saveChoice(other, only17(s), [v6, v7], { full: MIB }), { kind: "update", old: v6, latest: v7, android: "17" });
	// Another build that no kept release runs: gone, with the save's release id.
	assert.deepEqual(saveChoice(other, only17(s), [v7], { full: MIB }), { kind: "gone", old: "v6" });
	assert.deepEqual(saveChoice(other, only17(s), [], { full: MIB }), { kind: "gone", old: "v6" });
});

test("saveChoice: a build counts only when all four facts match, and the save's own release wins among kept ones of its build", () => {
	const s = served(), v7 = release("v7", servedBuild(s));
	for (const k of ["kernel", "image", "virgl", "glue"] as const) {
		const build = { ...servedBuild(s), [k]: k === "kernel" ? "1234" : sha("5") };
		const m = saveManifest({ release: "v7", build });
		assert.deepEqual(saveChoice(m, only17(s), [v7], { full: MIB }), { kind: "gone", old: "v7" }, k);
	}
	// Two kept releases of the same build (a page release): the save's own, else the newest of them.
	const a = release("v8", OLD_BUILD), b = release("v9", OLD_BUILD), v10 = release("v10", servedBuild(s));
	assert.deepEqual(saveChoice(saveManifest({ release: "v8", build: OLD_BUILD }), only17(s), [a, b, v10], { full: MIB }), { kind: "update", old: a, latest: v10, android: "17" });
	assert.deepEqual(saveChoice(saveManifest({ release: "v1", build: OLD_BUILD }), only17(s), [a, b, v10], { full: MIB }), { kind: "update", old: b, latest: v10, android: "17" });
	// On an older page, a save of the newest release: it is both the old and the latest.
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: servedBuild(s) }), only17({ ...s, kernel: { ...s.kernel, buildId: "77" } }), [v7, v10], { full: MIB }),
		{ kind: "update", old: v10, latest: v10, android: "17" });
});

test("saveChoice agrees with the page's gates (saveBuildMismatch, then memoryRefusal), and servedBuild is what a save records", () => {
	const s = served();
	assert.deepEqual(servedBuild(s), { kernel: "6d76af28e3c0", image: sha("a"), virgl: sha("1"), glue: sha("2") }, "the image the guest sees, not the served file");
	assert.deepEqual(servedBuild(s), saveManifest().build);
	for (const build of [saveManifest().build, OLD_BUILD, { ...OLD_BUILD, kernel: "6d76af28e3c0" }]) {
		for (const memoryMiB of [MIB, 2048]) {
			const m = saveManifest({ build, memoryMiB });
			assert.equal(saveChoice(m, only17(s), [], { full: MIB }).kind === "continue", (saveBuildMismatch(m, s) ?? memoryRefusal(m, { full: MIB })) === null, JSON.stringify({ build, memoryMiB }));
		}
	}
});

test("only local pages continue larger Full phones, still checking kind and build", () => {
	const builds = only17(served());
	for (const local of [false, true]) {
		const kinds = pageKinds(local);
		for (const memoryMiB of [1536, 2048, 2560, 3072, 4096]) {
			for (const variant of ["full", "lite"] as const) {
				const m = saveManifest({ memoryMiB, variant });
				const fits = variant === "lite" ? memoryMiB === 1536 : memoryMiB === 2048 || (local && [3072, 4096].includes(memoryMiB));
				assert.equal(memoryRefusal(m, kinds) === null, fits, `${local} ${variant} ${memoryMiB}`);
				assert.equal(saveChoice(m, builds, [], kinds).kind, fits ? "continue" : "gone");
				assert.equal(saveChoice({ ...m, build: OLD_BUILD }, builds, [], kinds).kind, "gone");
			}
		}
	}
});

test("saveChoice: same build and memory → continue", () => {
	const s = served();
	for (const mib of [MIB, 1536, 2048]) {
		const m = saveManifest({ release: "v7", memoryMiB: mib });
		assert.deepEqual(saveChoice(m, only17(s), [release("v7", servedBuild(s), { memoryMiB: mib })], { full: mib }), { kind: "continue", android: "17" }, String(mib));
		assert.deepEqual(saveChoice(m, only17(s), [], { full: mib }), { kind: "continue", android: "17" }, `${mib}: no list needed`);
	}
});

test("saveChoice: same build, other memory → update to the kept release of that build and memory", () => {
	const s = served();
	const v7 = release("v7", servedBuild(s), { memoryMiB: 2048 }), v9 = release("v9", servedBuild(s), { memoryMiB: 1536 });
	// A 2048 MiB save on a 1536 MiB page of the same build: the update card to v7, never continue.
	const old = saveManifest({ release: "v7", memoryMiB: 2048 });
	assert.deepEqual(saveChoice(old, only17(s), [v7, v9], { full: 1536 }), { kind: "update", old: v7, latest: v9, android: "17" });
	// The release it names does not win against its memory.
	assert.deepEqual(saveChoice(saveManifest({ release: "v9", memoryMiB: 2048 }), only17(s), [v7, v9], { full: 1536 }), { kind: "update", old: v7, latest: v9, android: "17" });
	// No kept release of its build and memory: gone.
	assert.deepEqual(saveChoice(old, only17(s), [v9], { full: 1536 }), { kind: "gone", old: "v7" });
	assert.deepEqual(saveChoice(old, only17(s), [release("v8", OLD_BUILD, { memoryMiB: 2048 }), v9], { full: 1536 }), { kind: "gone", old: "v7" });
	// On v7's page (2048 MiB) the same save continues.
	assert.deepEqual(saveChoice(old, only17(s), [v7, v9], { full: 2048 }), { kind: "continue", android: "17" });
});

/** v12's page and entry run full phones of 2048 MiB and lite ones of 1536; v11's full ones only. */
const V12_KINDS = { full: 2048, lite: 1536 } as const;

test("saveChoice: a lite save on v11's entry (no liteMemoryMiB) is not v11's; on v12's it continues", () => {
	const s = served(), b = servedBuild(s);
	const v11 = release("v11", b, { memoryMiB: 2048 }), v12 = release("v12", b, { memoryMiB: 2048, liteMemoryMiB: 1536 });
	const lite = saveManifest({ release: "v11", memoryMiB: 1536, variant: "lite" });
	// v11's page and its entry run no lite phone: no card for it, whatever release the save names.
	assert.deepEqual(saveChoice(lite, only17(s), [v11], { full: 2048 }), { kind: "gone", old: "v11" });
	// A later page of another build offers the kept release that runs its build, kind and memory.
	const later = only17({ ...s, kernel: { ...s.kernel, buildId: "77" } });
	assert.deepEqual(saveChoice(lite, later, [v11, v12], V12_KINDS), { kind: "update", old: v12, latest: v12, android: "17" });
	// A full save of 1536 MiB is no phone either release runs.
	assert.deepEqual(saveChoice(saveManifest({ release: "v12", memoryMiB: 1536 }), later, [v11, v12], V12_KINDS), { kind: "gone", old: "v12" });
	// On v12's page it continues; a lite save of another memory does not.
	assert.deepEqual(saveChoice(lite, only17(s), [v11, v12], V12_KINDS), { kind: "continue", android: "17" });
	assert.deepEqual(saveChoice(saveManifest({ release: "v12", memoryMiB: 2048, variant: "lite" }), only17(s), [v11, v12], V12_KINDS), { kind: "gone", old: "v12" });
	// A full save of 2048 MiB with or without its variant named continues there too.
	for (const variant of [undefined, "full"] as const)
		assert.deepEqual(saveChoice(saveManifest({ memoryMiB: 2048, ...(variant ? { variant } : {}) }), only17(s), [v11, v12], V12_KINDS), { kind: "continue", android: "17" }, String(variant));
});

test("saveChoice: a v11 save of 15 continues on v12 while its image is the same, one of 17 gets v11's card", () => {
	// v12 keeps v11's kernel, renderer and 15 image; its 17 image is new.
	const I15 = sha("5"), V17 = { ...B17, image: sha("7") };
	const v11 = release("v11", B17, { images: { "15": I15 }, memoryMiB: 2048 });
	const v12 = release("v12", V17, { images: { "15": I15 }, memoryMiB: 2048, liteMemoryMiB: 1536 });
	const v12Page: PageBuilds = { "17": V17, "15": { ...V17, image: I15 } };
	assert.deepEqual(saveChoice(saveManifest({ release: "v11", build: { ...B17, image: I15 }, memoryMiB: 2048 }), v12Page, [v11, v12], V12_KINDS), { kind: "continue", android: "15" });
	assert.deepEqual(saveChoice(saveManifest({ release: "v11", build: B17, memoryMiB: 2048 }), v12Page, [v11, v12], V12_KINDS), { kind: "update", old: v11, latest: v12, android: "17" });
});

/** v10's page: 17's build (v9's) and 16's, which differs from it by the image alone. */
const B17 = { kernel: "6d76af28e3c0", image: sha("a"), virgl: sha("1"), glue: sha("2") };
const B16 = { ...B17, image: sha("6") };
const v10Builds: PageBuilds = { "17": B17, "16": B16 };

test("saveChoice: a 16 save on a page serving 16 → continue 16", () => {
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: B16 }), v10Builds, [], { full: MIB }), { kind: "continue", android: "16" });
	// Its memory still counts.
	const v10 = release("v10", B17, { images: { "16": B16.image }, memoryMiB: 2048 });
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: B16, memoryMiB: 2048 }), v10Builds, [v10], { full: MIB }),
		{ kind: "update", old: v10, latest: v10, android: "16" });
});

test("saveChoice: a v9 save on v10's builds (same 17 build) → continue 17", () => {
	assert.deepEqual(saveManifest().build, B17);
	assert.deepEqual(saveChoice(saveManifest({ release: "v9" }), v10Builds, [], { full: MIB }), { kind: "continue", android: "17" });
});

test("saveChoice: a 16 save of a kept release's images → update, android 16", () => {
	const v10 = release("v10", B17, { images: { "16": B16.image } });
	const N17 = { ...B17, kernel: "0123abcd" }, v11 = release("v11", N17, { images: { "16": sha("8") } });
	const builds: PageBuilds = { "17": N17, "16": { ...N17, image: sha("8") } };
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: B16 }), builds, [v10, v11], { full: MIB }), { kind: "update", old: v10, latest: v11, android: "16" });
	// The same save names a release that no longer runs it: the newest kept one that does.
	assert.deepEqual(saveChoice(saveManifest({ release: "v11", build: B16 }), builds, [v10, v11], { full: MIB }), { kind: "update", old: v10, latest: v11, android: "16" });
	// v10's 17 save is 17's there.
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: B17 }), builds, [v10, v11], { full: MIB }), { kind: "update", old: v10, latest: v11, android: "17" });
});

test("saveChoice: a 17 save of v9's build gets the update to v9 when the page serves the new 17 build", () => {
	// v10.1 rebuilt release v10 with a new 17 image: v9 keeps the old 17 build, v10 names the new one.
	const N17 = { ...B17, image: sha("c") }, builds: PageBuilds = { "17": N17, "16": B16 };
	const v9 = release("v9", B17), v10 = release("v10", N17, { images: { "16": B16.image } });
	for (const id of ["v9", "v10"]) assert.deepEqual(saveChoice(saveManifest({ release: id }), builds, [v9, v10], { full: MIB }), { kind: "update", old: v9, latest: v10, android: "17" }, id);
	// A save of the new 17 build continues.
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: N17 }), builds, [v9, v10], { full: MIB }), { kind: "continue", android: "17" });
});

test("saveChoice: a save of nothing kept → gone", () => {
	const v10 = release("v10", B17, { images: { "16": B16.image } });
	const m = saveManifest({ release: "v10", build: { ...B16, image: sha("9") } });
	assert.deepEqual(saveChoice(m, v10Builds, [v10], { full: MIB }), { kind: "gone", old: "v10" });
	// A 16 image on a release's 17 build of another kernel is no build it runs.
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: { ...B16, kernel: "77" } }), v10Builds, [v10], { full: MIB }), { kind: "gone", old: "v10" });
});

test("pageBuilds, releaseBuilds and versionOfImage: 17's build, and each other version's with its own image", () => {
	const s = served();
	const p: AndroidPage = { ...s, versions: { "16": { ...s.distro, sha256: sha("5"), imageSha256: sha("6") } } };
	assert.deepEqual(pageBuilds({ ...s, versions: {} }), { "17": servedBuild(s) });
	assert.deepEqual(pageBuilds(p), { "17": B17, "16": B16 }, "the image the guest sees, not the served file");
	assert.deepEqual(releaseBuilds(release("v9", B17)), { "17": B17 });
	assert.deepEqual(releaseBuilds(release("v10", B17, { images: { "16": B16.image, "15": sha("7") } })), { "17": B17, "16": B16, "15": { ...B17, image: sha("7") } });
	assert.equal(versionOfImage(v10Builds, B16), "16");
	assert.equal(versionOfImage(v10Builds, B17), "17");
	assert.equal(versionOfImage(v10Builds, { ...B16, glue: sha("3") }), null);
	assert.equal(versionOfImage({}, B17), null);
});

test("saveChoice: a gone save's release id is shown cleaned (a loaded file's is untrusted)", () => {
	const m = (r: string) => saveManifest({ release: r, build: OLD_BUILD });
	assert.deepEqual(saveChoice(m("<b>v5</b>"), only17(served()), [], { full: MIB }), { kind: "gone", old: "bv5b" });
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

test("parseReleases reads images: the image of each version served beside 17", () => {
	const v10 = release("v10", OLD_BUILD, { images: { "16": sha("6"), "15": sha("7") } });
	assert.deepEqual(parseReleases([v10]), [v10]);
	assert.deepEqual(parseReleases([release("v10", OLD_BUILD, { images: { "16": sha("6") } })])[0]!.images, { "16": sha("6") });
});

test("parseReleases: no images → {}", () => {
	const { images: _, ...v9 } = release("v9", OLD_BUILD);
	assert.deepEqual(parseReleases([v9]), [{ ...v9, images: {} }]);
});

test("parseReleases refuses images of 17 or another key, or one that is not a SHA-256", () => {
	const v10 = release("v10", OLD_BUILD);
	const bad: [string, unknown][] = [
		["17's", { "17": sha("6") }],
		["14's", { "14": sha("6") }],
		["a word key", { android16: sha("6") }],
		["not a SHA-256", { "16": "x" }],
		["upper case", { "16": sha("A") }],
		["a number", { "16": 16 }],
		["a list", [sha("6")]],
		["null", null],
		["a string", sha("6")],
	];
	for (const [what, images] of bad) assert.throws(() => parseReleases([{ ...v10, images }]), /^Error: the releases list is refused: v10 /, what);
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

test("parseReleases: liteMemoryMiB is kept where an entry lists it, absent where it does not, and refused when not a positive integer", () => {
	const v11 = release("v11", OLD_BUILD, { memoryMiB: 2048 }), v12 = release("v12", servedBuild(served()), { memoryMiB: 2048, liteMemoryMiB: 1536 });
	const [a, b] = parseReleases([v11, v12]);
	assert.deepEqual([a, b], [v11, v12]);
	assert.equal("liteMemoryMiB" in a!, false, "an older entry runs no lite phone");
	for (const liteMemoryMiB of [0, -1536, 1.5, "1536", null, 1e300, [1536]])
		assert.throws(() => parseReleases([{ ...v12, liteMemoryMiB }]), /^Error: the releases list is refused: v12 names a lite memory .* that is not a whole number of MiB$/, JSON.stringify(liteMemoryMiB));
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

test("releases: v13 continues a v12 saved phone with one press", () => {
	assert.equal(RELEASE, "v13");
	// v13 keeps v12's build and memories, so a v12 save, full or lite, continues here and no update card shows.
	const b = servedBuild(served()), over = { memoryMiB: 2048, liteMemoryMiB: 1536 };
	const kept = [release("v12", b, over), release(RELEASE, b, over)];
	for (const save of [{ memoryMiB: 2048 }, { memoryMiB: 1536, variant: "lite" as const }])
		assert.deepEqual(saveChoice(saveManifest({ release: "v12", ...save }), only17(served()), kept, pageKinds(false)), { kind: "continue", android: "17" });
});

test("release: v13 at /v13/, with 2048 and 1536 MiB", () => {
	assert.equal(RELEASE, "v13");
	assert.equal(`/${RELEASE}/`, "/v13/");
	assert.equal(RELEASE_LITE_MEMORY_MIB, 1536);
	assert.equal(RELEASE_MEMORY_MIB, 2048);
});

test("this page runs lite phones of 1536 MiB beside its full ones", () => {
	assert.equal(RELEASE_LITE_MEMORY_MIB, 1536);
});

test("releaseHref: a release's page keeps the visit's query and names the android version", () => {
	assert.equal(releaseHref("/v6/", "", "17"), "/v6/?android=17");
	assert.equal(releaseHref("/v6/", "?", "17"), "/v6/?android=17");
	assert.equal(releaseHref("/v6/", "?gpu=0&cpus=4", "17"), "/v6/?gpu=0&cpus=4&android=17");
	assert.equal(releaseHref("/v10/", "?cpus=8", "16"), "/v10/?cpus=8&android=16");
	// The version given replaces the visit's; the other parameters are kept as written.
	assert.equal(releaseHref("/v10/", "?android=15&wisp=wss://relay.example/&android=17", "16"), "/v10/?wisp=wss://relay.example/&android=16");
	assert.equal(releaseHref("/v10/", "?%61ndroid=15&x=%2F", "16"), "/v10/?x=%2F&android=16");
	// The parameters `drop` names go, written in any form; the others stay as written.
	assert.equal(releaseHref("/v10/", "?cpus=8&wisp=wss://relay.example/&fresh=1&%73tart=1&restore=/x.json&gpu=0", "16", ["cpus", "fresh", "start", "restore"]), "/v10/?wisp=wss://relay.example/&gpu=0&android=16");
	assert.equal(releaseHref("/v10/", "?cpus=8", "17", []), "/v10/?cpus=8&android=17");
});

test("RELEASE_CHANGES: what v13 brings, in plain words", () => {
	assert.deepEqual(RELEASE_CHANGES, [
		"A new page, laid out as a workbench around the phone, with a status bar under it.",
		"Panels for Phones, Files, Debug, AI, Internet and Settings, and under the phone the terminal, logs and transfers.",
		"A command list: find a panel or an action by its name, on ⌘K or Ctrl+K.",
		"A new phone layout: a tab bar, and panels that open over the screen.",
	]);
});

test("saveChoice: a v10 save gets the update to v10 when the page serves v11's build", () => {
	// v11 serves a new kernel build; v10 keeps the old one.
	const N17 = { ...B17, kernel: "7c0657fbb826" }, builds: PageBuilds = { "17": N17 };
	const v10 = release("v10", B17), v11 = release("v11", N17);
	assert.deepEqual(saveChoice(saveManifest({ release: "v10", build: B17 }), builds, [v10, v11], { full: MIB }), { kind: "update", old: v10, latest: v11, android: "17" });
});

test("loadHref: another release's file link opens it with ?load=1", () => {
	assert.equal(loadHref("/v10/"), "/v10/?load=1");
});
