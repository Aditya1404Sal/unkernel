// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Android versions the page serves (src/android-versions.ts): each version's names in the browser and paths on the
// site (17 keeps v9's names; its sets are v10's), which version a visit runs (versionOf), the choices a version starts at
// (defaultPick, switchPick, linkChoices), and the page's files per version (android-manifest.ts servedFor, servedVersions).
//
//   node --test web/test/android-versions.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
	ANDROID_KEY, ANDROID_VERSIONS, DEFAULT_ANDROID, FRESH_BOOT_MIN, VERSIONS, defaultPick, linkChoices, lockOf, switchPick, versionOf, type AndroidVersion, type VersionFacts,
} from "../src/android-versions.ts";
import { servedFor, servedVersions, type AndroidPage } from "../src/android-manifest.ts";

const sha = (c: string) => c.repeat(64);

test("17's names are v9's, its sets v12's", () => {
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
		sets: "/lineage/v12/17/sets.json",
		gpu: "/lineage/v12/17/gpu.json",
		set: { 480: "/lineage/v12/17/480/set.json", 720: "/lineage/v12/17/720/set.json", 1080: "/lineage/v12/17/1080/set.json", 1440: "/lineage/v12/17/1440/set.json" },
		saved: ["1080-4", "1080-8", "1440-4", "1440-8", "720-4", "480-4", "480-4-lite"],
		defaultSet: "1080-4",
		liteSet: "/lineage/v12/17/480-lite/set.json",
		signIn: true,
	});
	assert.equal(lockOf("17"), "kwdisk:android");
	assert.equal(FRESH_BOOT_MIN["17"], undefined);
});

test("16's and 15's rows: their LineageOS, their own names, and sets at 1440p, 720p and 480p with 4 CPUs", () => {
	assert.deepEqual(VERSIONS["16"], {
		lineage: "23.2",
		patch: "October 2026",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.10.18",
		disk: { name: "android16", version: "gpu1" },
		savedDir: "wasmdroid-saved-16",
		phonesDir: "wasmdroid-phones-16",
		storeDir: "wasmdroid-16",
		sets: "/lineage/v12/16/sets.json",
		gpu: "/lineage/v12/16/gpu.json",
		set: { 480: "/lineage/v12/16/480/set.json", 720: "/lineage/v12/16/720/set.json", 1080: null, 1440: "/lineage/v12/16/1440/set.json" },
		saved: ["1440-4", "720-4", "480-4"],
		defaultSet: "1440-4",
		liteSet: null,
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
		sets: "/lineage/v12/15/sets.json",
		gpu: "/lineage/v12/15/gpu.json",
		set: { 480: "/lineage/v12/15/480/set.json", 720: "/lineage/v12/15/720/set.json", 1080: null, 1440: "/lineage/v12/15/1440/set.json" },
		saved: ["1440-4", "720-4", "480-4"],
		defaultSet: "1440-4",
		liteSet: null,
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

/** The versions with the sets v12 serves: 15 and 16 at 1440p, 720p and 480p; 17 at all four, and lite. */
const small = (v: AndroidVersion) => ({ ...VERSIONS[v].set, "720": `/lineage/v12/${v}/720/set.json`, "480": `/lineage/v12/${v}/480/set.json` });
const V12: Record<AndroidVersion, VersionFacts> = {
	"15": { ...VERSIONS["15"], set: small("15"), saved: ["1440-4", "720-4", "480-4"] },
	"16": { ...VERSIONS["16"], set: small("16"), saved: ["1440-4", "720-4", "480-4"] },
	"17": { ...VERSIONS["17"], set: small("17"), saved: [...VERSIONS["17"].saved, "720-4", "480-4", "480-4-lite"], liteSet: "/lineage/v12/17/480-lite/set.json" },
};

test("defaultPick: 15 and 16 start at 1440p with 4 CPUs, 17 at 1080p, also with three sets", () => {
	for (const table of [VERSIONS, V12]) {
		assert.deepEqual(defaultPick("15", table), { res: "1440", cpus: 4 });
		assert.deepEqual(defaultPick("16", table), { res: "1440", cpus: 4 });
		assert.deepEqual(defaultPick("17", table), { res: "1080", cpus: 4 });
	}
	assert.deepEqual(defaultPick("16"), { res: "1440", cpus: 4 }, "the page's own table");
	for (const v of ANDROID_VERSIONS) assert.ok(VERSIONS[v].saved.includes(VERSIONS[v].defaultSet), `${v}'s default is one of its sets`);
});

test("switchPick: the stored size and count stand where the version has a set of them, else its default", () => {
	// Today: 15 and 16 keep only their 1440p set's choices; 17 every one of its own.
	assert.equal(switchPick("16", { res: "1440", cpus: 4 }), null);
	assert.deepEqual(switchPick("16", { res: "1080", cpus: 4 }), { res: "1440", cpus: 4 }, "no fresh 1080p boot after a switch");
	assert.deepEqual(switchPick("15", { res: "1440", cpus: 8 }), { res: "1440", cpus: 4 });
	assert.equal(switchPick("16", { res: "720", cpus: 4 }), null, "720p has a set now");
	for (const res of ["1080", "1440"] as const) for (const cpus of [4, 8] as const) assert.equal(switchPick("17", { res, cpus }), null, `17 ${res}/${cpus}`);
	assert.equal(switchPick("17", { res: "480", cpus: 4 }), null);
	// With three sets a pick of 15 or 16 keeps a small size, and still leaves 1080p for its default.
	assert.equal(switchPick("16", { res: "480", cpus: 4 }, V12), null);
	assert.equal(switchPick("15", { res: "720", cpus: 4 }, V12), null);
	assert.deepEqual(switchPick("16", { res: "1080", cpus: 4 }, V12), { res: "1440", cpus: 4 });
	assert.deepEqual(switchPick("16", { res: "720", cpus: 8 }, V12), { res: "1440", cpus: 4 });
	assert.deepEqual(switchPick("17", { res: "720", cpus: 8 }, V12), { res: "1080", cpus: 4 }, "17 has no 8-CPU small sets");
	assert.equal(switchPick("17", { res: "480", cpus: 4 }, V12), null);
});

test("linkChoices: a link to 16 in a browser with no Screen or CPU choice starts at 16's set; any stored choice stands", () => {
	const none = { res: null, cpus: null };
	assert.deepEqual(linkChoices("16", true, none), { res: "1440", cpus: 4 });
	assert.deepEqual(linkChoices("15", true, none), { res: "1440", cpus: 4 });
	assert.equal(linkChoices("16", true, { res: "1080", cpus: null }), null, "a stored screen");
	assert.equal(linkChoices("16", true, { res: null, cpus: "8" }), null, "a stored CPU count");
	assert.equal(linkChoices("16", false, none), null, "no link: the stored version");
	assert.deepEqual(linkChoices("17", true, none), { res: "1080", cpus: 4 }, "17's default: what a visit with no choice runs");
	assert.deepEqual(linkChoices("16", true, none, V12), { res: "1440", cpus: 4 }, "also with three sets");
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

test("versions: every set in saved has a path under /lineage/v12/", () => {
	for (const v of ANDROID_VERSIONS) {
		const f = VERSIONS[v];
		for (const p of [f.sets, f.gpu, ...Object.values(f.set), f.liteSet]) if (p !== null) assert.match(p, new RegExp(`^/lineage/v12/${v}/`), `${v} ${p}`);
		for (const id of f.saved) {
			const [res, , kind] = id.split("-") as [keyof typeof f.set, string, string | undefined];
			const path = kind === "lite" ? f.liteSet : f.set[res];
			assert.ok(path, `${v}'s set ${id} has a path`);
			assert.match(path!, /^\/lineage\/v12\//);
		}
	}
});

test("versions: 17 lite's set is 480-lite/set.json with 4 CPUs; 15 and 16 have no lite set", () => {
	assert.equal(VERSIONS["17"].liteSet, "/lineage/v12/17/480-lite/set.json");
	assert.ok(VERSIONS["17"].saved.includes("480-4-lite"));
	assert.equal(VERSIONS["15"].liteSet, null);
	assert.equal(VERSIONS["16"].liteSet, null);
});
