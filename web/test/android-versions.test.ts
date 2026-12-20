// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Android versions the page serves (src/android-versions.ts): each version's names in the browser and paths on the
// site (17 keeps v9's names; its sets are v10's), which version a visit runs (versionOf), the choices a link to a one-set version starts at
// (oneSet, linkChoices), and the page's files per version (android-manifest.ts servedFor, servedVersions).
//
//   node --test web/test/android-versions.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { ANDROID_KEY, ANDROID_VERSIONS, DEFAULT_ANDROID, FRESH_BOOT_MIN, VERSIONS, linkChoices, lockOf, oneSet, versionOf, type AndroidVersion } from "../src/android-versions.ts";
import { servedFor, servedVersions, type AndroidPage } from "../src/android-manifest.ts";

const sha = (c: string) => c.repeat(64);

test("17's names are v9's, its sets v10's", () => {
	assert.deepEqual(ANDROID_VERSIONS, ["15", "16", "17"]);
	assert.equal(DEFAULT_ANDROID, "17");
	assert.equal(ANDROID_KEY, "wasmdroid.android");
	assert.deepEqual(VERSIONS["17"], {
		lineage: "24",
		patch: "November 2026",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.11.29",
		disk: { name: "android", version: "gpu1" },
		savedDir: "wasmdroid-saved",
		phonesDir: "wasmdroid-phones-17",
		storeDir: "wasmdroid",
		sets: "/lineage/v10/17/sets.json",
		gpu: "/lineage/v10/17/gpu.json",
		set: { 1080: "/lineage/v10/17/1080/set.json", 1440: "/lineage/v10/17/1440/set.json" },
		saved: ["1080-4", "1080-8", "1440-4", "1440-8"],
		signIn: true,
	});
	assert.equal(lockOf("17"), "kwdisk:android");
	assert.equal(FRESH_BOOT_MIN["17"], undefined);
});

test("16's and 15's rows: their LineageOS, their own names, and one set at 1440p with 4 CPUs", () => {
	assert.deepEqual(VERSIONS["16"], {
		lineage: "23.2",
		patch: "October 2026",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.10.18",
		disk: { name: "android16", version: "gpu1" },
		savedDir: "wasmdroid-saved-16",
		phonesDir: "wasmdroid-phones-16",
		storeDir: "wasmdroid-16",
		sets: "/lineage/v10/16/sets.json",
		gpu: "/lineage/v10/16/gpu.json",
		set: { 1080: null, 1440: "/lineage/v10/16/1440/set.json" },
		saved: ["1440-4"],
		signIn: true,
	});
	assert.deepEqual(VERSIONS["15"], {
		lineage: "22.2",
		patch: "October 2025",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2025.10.11",
		disk: { name: "android15", version: "gpu1" },
		savedDir: "wasmdroid-saved-15",
		phonesDir: "wasmdroid-phones-15",
		storeDir: "wasmdroid-15",
		sets: "/lineage/v10/15/sets.json",
		gpu: "/lineage/v10/15/gpu.json",
		set: { 1080: null, 1440: "/lineage/v10/15/1440/set.json" },
		saved: ["1440-4"],
		signIn: true,
	});
	assert.equal(lockOf("16"), "kwdisk:android16");
	assert.equal(lockOf("15"), "kwdisk:android15");
});

test("15's and 16's names differ from each other and from 17's", () => {
	const names = (v: AndroidVersion) => {
		const r = VERSIONS[v];
		return [r.disk.name, r.savedDir, r.phonesDir, r.storeDir, r.sets, r.gpu, ...Object.values(r.set).filter((s) => s !== null), lockOf(v)];
	};
	const all = ANDROID_VERSIONS.flatMap(names);
	assert.equal(new Set(all).size, all.length, all.join(" "));
	// The disk's version is the same for all: the name alone keeps them apart.
	for (const v of ANDROID_VERSIONS) assert.equal(VERSIONS[v].disk.version, "gpu1", v);
});

test("phonesDir: wasmdroid-phones-15, -16 and -17; savedDir and storeDir unchanged", () => {
	assert.deepEqual(ANDROID_VERSIONS.map((v) => VERSIONS[v].phonesDir), ["wasmdroid-phones-15", "wasmdroid-phones-16", "wasmdroid-phones-17"]);
	assert.deepEqual(ANDROID_VERSIONS.map((v) => VERSIONS[v].savedDir), ["wasmdroid-saved-15", "wasmdroid-saved-16", "wasmdroid-saved"]);
	assert.deepEqual(ANDROID_VERSIONS.map((v) => VERSIONS[v].storeDir), ["wasmdroid-15", "wasmdroid-16", "wasmdroid"]);
	// A sibling of every savedDir, never inside one (older pages remove savedDir whole).
	for (const v of ANDROID_VERSIONS) for (const o of ANDROID_VERSIONS) assert.ok(!VERSIONS[v].phonesDir.startsWith(`${VERSIONS[o].savedDir}/`));
});

const ALL: readonly AndroidVersion[] = ["15", "16", "17"];
const ONLY_17: readonly AndroidVersion[] = ["17"];
const v = (o: Partial<Parameters<typeof versionOf>[0]>) => versionOf({ param: null, stored: null, share: false, served: ALL, ...o });

test("versionOf: param 16 served → 16, stored", () => {
	assert.deepEqual(v({ param: "16" }), { v: "16", why: null, store: true });
	assert.deepEqual(v({ param: "16", stored: "15" }), { v: "16", why: null, store: true }, "the param wins over the stored choice");
	assert.deepEqual(v({ param: "17", stored: "16" }), { v: "17", why: null, store: true });
});

test("versionOf: param 14 → the stored choice or 17, why names ?android=14", () => {
	const a = v({ param: "14", stored: "16" });
	assert.equal(a.v, "16");
	assert.equal(a.store, false);
	assert.match(a.why ?? "", /\?android=14\b/);
	const b = v({ param: "14" });
	assert.equal(b.v, "17");
	assert.equal(b.store, false);
	assert.match(b.why ?? "", /\?android=14\b/);
	// An untrusted param is shown cleaned and short.
	assert.match(v({ param: "<b>1</b>" }).why ?? "", /\?android=b1b\b/);
	assert.ok((v({ param: "x".repeat(500) }).why ?? "").length < 120);
});

test("versionOf: param 16 not served → 17, why", () => {
	const r = versionOf({ param: "16", stored: null, share: false, served: ONLY_17 });
	assert.equal(r.v, "17");
	assert.equal(r.store, false);
	assert.match(r.why ?? "", /this page does not serve Android 16/);
});

test("versionOf: a share with no param → 17 even when 16 is stored, not stored", () => {
	assert.deepEqual(v({ share: true, stored: "16" }), { v: "17", why: null, store: false });
});

test("versionOf: a share with param 16 → 16", () => {
	assert.deepEqual(v({ share: true, param: "16", stored: "15" }), { v: "16", why: null, store: true });
	// A share of a version the page does not serve runs 17, never the stored choice.
	const r = versionOf({ param: "16", stored: "15", share: true, served: ["15", "17"] });
	assert.equal(r.v, "17");
	assert.match(r.why ?? "", /this page does not serve Android 16/);
});

test("versionOf: stored 15 not served → 17, why, the stored value kept", () => {
	const r = versionOf({ param: null, stored: "15", share: false, served: ["16", "17"] });
	assert.equal(r.v, "17");
	assert.equal(r.store, false, "the stored 15 stays for a page that serves it");
	assert.match(r.why ?? "", /this page does not serve Android 15/);
	// A stored version that is served runs, and needs no store.
	assert.deepEqual(v({ stored: "15" }), { v: "15", why: null, store: false });
});

test("versionOf: nothing → 17", () => {
	assert.deepEqual(v({}), { v: "17", why: null, store: false });
	assert.deepEqual(versionOf({ param: null, stored: null, share: false, served: ONLY_17 }), { v: "17", why: null, store: false });
	assert.deepEqual(v({ param: "", stored: "" }), { v: "17", why: null, store: false }, "an empty ?android= is none");
});

test("oneSet: 15's and 16's only set is 1440p with 4 CPUs; 17 has more", () => {
	assert.deepEqual(oneSet("16"), { res: "1440", cpus: "4" });
	assert.deepEqual(oneSet("15"), { res: "1440", cpus: "4" });
	assert.equal(oneSet("17"), null);
});

test("linkChoices: a link to 16 in a browser with no Screen or CPU choice starts at 16's set; any stored choice stands", () => {
	const none = { res: null, cpus: null };
	assert.deepEqual(linkChoices("16", true, none), { res: "1440", cpus: "4" });
	assert.deepEqual(linkChoices("15", true, none), { res: "1440", cpus: "4" });
	assert.equal(linkChoices("16", true, { res: "1080", cpus: null }), null, "a stored screen");
	assert.equal(linkChoices("16", true, { res: null, cpus: "8" }), null, "a stored CPU count");
	assert.equal(linkChoices("16", false, none), null, "no link: the stored version");
	assert.equal(linkChoices("17", true, none), null, "17's sets cover every choice");
});

/** A page as the virtual module gives it: 17's files and 16's image. */
function page(versions: AndroidPage["versions"] = {}): AndroidPage {
	const distro = (url: string, c: string): AndroidPage["distro"] =>
		({ url, size: 6, sha256: sha(c), imageSha256: sha(c), imageId: null, front: null, pieces: [], remap: null, trace: false });
	return {
		kernel: { url: "/v10/_android/unkernel.wasm", size: 5, sha256: sha("f"), buildId: "6d76af28e3c0" },
		distro: distro("/files/distros/android-aaaa.erofs", "a"),
		gl: { virgl: { file: "virgl.wasm", size: 7, sha256: sha("1") }, glue: { file: "virgl.mjs", sha256: sha("2") } },
		versions,
	};
}

test("servedFor: a version's image with the page's kernel and renderer, in Served's shape", () => {
	const d16: AndroidPage["distro"] = { ...page().distro, url: "/files/distros/android-bbbb.erofs", sha256: sha("b"), imageSha256: sha("c") };
	const p = page({ "16": d16 });
	assert.deepEqual(servedFor(p, "17"), { kernel: p.kernel, distro: p.distro, gl: p.gl });
	assert.deepEqual(servedFor(p, "16"), { kernel: p.kernel, distro: d16, gl: p.gl });
	assert.throws(() => servedFor(p, "15"), /this page does not serve Android 15/);
});

test("servedVersions: ascending, 17 always", () => {
	assert.deepEqual(servedVersions(page()), ["17"]);
	const d = page().distro;
	assert.deepEqual(servedVersions(page({ "16": d })), ["16", "17"]);
	assert.deepEqual(servedVersions(page({ "16": d, "15": d })), ["15", "16", "17"]);
});
