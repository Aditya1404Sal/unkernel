// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the bundle reader (src/android-bundle.ts): the format by content, the parts for 64-bit ARM, and
// every refusal, against zip files made in memory (test/zip-fixture.ts).
//
//   node --test web/test/android-bundle.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
	OBB_NAME, PACKAGE_NAME, PART_NAME, REFUSE_AAB, REFUSE_CPU, REFUSE_GAME_NAME, REFUSE_NO_BASE, REFUSE_NO_PACKAGE, REFUSE_PART_NAME,
	REFUSE_UNKNOWN, REFUSE_VARIANTS, Refusal, bundlePlan, cpuOf, damaged, gameNoRoom, kindOf,
} from "../src/android-bundle.ts";
import { LOCKED, NOT_ZIP, PACKED, zipDirectory } from "../src/zip-read.ts";
import { zipFile, type FixtureEntry } from "./zip-fixture.ts";

const e = (name: string, data = name, extra: Partial<FixtureEntry> = {}): FixtureEntry => ({ name, data, ...extra });
async function plan(name: string, entries: FixtureEntry[]) {
	const f = zipFile(name, entries);
	const es = await zipDirectory(f);
	return bundlePlan(f, es, kindOf(es.map((x) => x.name)) as "apks");
}
const summary = (p: Awaited<ReturnType<typeof plan>>) => ({
	format: p.format, parts: p.parts.map((x) => x.name), left: p.left, game: p.game.map((g) => g.name), pkg: p.pkg, partBytes: p.partBytes, gameBytes: p.gameBytes,
});
const refused = (p: Promise<unknown>, msg: string) => assert.rejects(p, (x) => x instanceof Refusal && x.message === msg);
const size = (s: string) => new TextEncoder().encode(s).length;

test("kindOf: the format by content, AndroidManifest.xml first; .aab and anything else refused", () => {
	assert.equal(kindOf(["AndroidManifest.xml", "classes.dex", "manifest.json", "base.apk"]), "apk");
	assert.equal(kindOf(["manifest.json", "com.x.apk"]), "xapk");
	assert.equal(kindOf(["toc.pb", "splits/base-master.apk"]), "bundletool");
	assert.equal(kindOf(["base.apk", "split_config.en.apk", "info.json", "icon.png"]), "apkm");
	assert.equal(kindOf(["base.apk", "split_config.en.apk", "meta.sai_v2.json"]), "apks");
	for (const n of [["BundleConfig.pb", "base/dex/classes.dex"], ["base/manifest/AndroidManifest.xml"]])
		assert.throws(() => kindOf(n), (x) => x instanceof Refusal && x.message === REFUSE_AAB);
	assert.equal(kindOf(["toc.pb", "universal.apk"]), "bundletool");
	for (const n of [[], ["readme.txt"], ["x/base.apk"]])
		assert.throws(() => kindOf(n), (x) => x instanceof Refusal && x.message === REFUSE_UNKNOWN);
});
test("cpuOf: the CPU token of a split's file name, else null", () => {
	const t: [string, string | null][] = [["split_config.arm64_v8a.apk", "arm64_v8a"], ["split_config.armeabi_v7a.apk", "armeabi_v7a"],
		["config.armeabi.apk", "armeabi"], ["config.x86_64.apk", "x86_64"], ["base-x86.apk", "x86"], ["base-mips64.apk", "mips64"],
		["config.arm64-v8a.apk", "arm64_v8a"], ["split_config.xxhdpi.apk", null], ["config.en.apk", null], ["base.apk", null], ["base-master.apk", null]];
	for (const [f, cpu] of t) assert.equal(cpuOf(f), cpu, f);
});

const SPLITS = ["split_config.armeabi_v7a.apk", "base.apk", "split_config.arm64_v8a.apk", "split_config.x86.apk", "split_config.xxhdpi.apk", "split_config.en.apk"];
test(".apkm: base first, the arm64 and non-CPU splits kept, the other CPUs left", async () => {
	const p = await plan("a.apkm", [...SPLITS.map((n) => e(n)), e("info.json", "{}"), e("icon.png")]);
	assert.deepEqual(summary(p), {
		format: "apkm", parts: ["0-base.apk", "1-split_config.arm64_v8a.apk", "2-split_config.xxhdpi.apk", "3-split_config.en.apk"],
		left: ["split_config.armeabi_v7a.apk", "split_config.x86.apk"], game: [], pkg: undefined,
		partBytes: ["base.apk", "split_config.arm64_v8a.apk", "split_config.xxhdpi.apk", "split_config.en.apk"].reduce((a, n) => a + size(n), 0), gameBytes: 0,
	});
});
test(".apks: the same without info.json", async () => {
	const p = await plan("a.apks", SPLITS.map((n) => e(n)));
	assert.equal(p.format, "apks");
	assert.deepEqual(p.parts.map((x) => x.name), ["0-base.apk", "1-split_config.arm64_v8a.apk", "2-split_config.xxhdpi.apk", "3-split_config.en.apk"]);
});
test("bundletool: splits and asset slices, base-master first, standalones, system and instant left out", async () => {
	const names = ["toc.pb", "splits/base-master.apk", "splits/base-arm64_v8a.apk", "splits/base-x86_64.apk", "splits/base-xhdpi.apk", "asset-slices/assets-master.apk",
		"standalones/standalone-arm64_v8a_hdpi.apk", "system/system.apk", "instant/instant-base-master.apk"];
	const p = await plan("a.apks", names.map((n) => e(n)));
	assert.equal(p.format, "bundletool");
	assert.deepEqual(p.parts.map((x) => x.name), ["0-base-master.apk", "1-base-arm64_v8a.apk", "2-base-xhdpi.apk", "3-assets-master.apk"]);
	assert.deepEqual(p.left, ["base-x86_64.apk"]);
});
const XAPK = JSON.stringify({ package_name: "com.example.game", split_apks: [{ file: "com.example.game.apk", id: "base" }, { file: "config.arm64_v8a.apk", id: "config.arm64_v8a" },
	{ file: "config.armeabi_v7a.apk", id: "config.armeabi_v7a" }, { file: "config.xxhdpi.apk", id: "config.xxhdpi" }] });
const OBB = "Android/obb/com.example.game/main.12.com.example.game.obb";
const xapkApks = ["com.example.game.apk", "config.arm64_v8a.apk", "config.armeabi_v7a.apk", "config.xxhdpi.apk"].map((n) => e(n));
test(".xapk: the manifest's split_apks, the OBB as game data, the package", async () => {
	const obb = "game data ".repeat(100);
	const p = await plan("a.xapk", [e("manifest.json", XAPK), ...xapkApks, e(OBB, obb), e("icon.png")]);
	assert.deepEqual(summary(p), {
		format: "xapk", parts: ["0-com.example.game.apk", "1-config.arm64_v8a.apk", "2-config.xxhdpi.apk"], left: ["config.armeabi_v7a.apk"],
		game: ["main.12.com.example.game.obb"], pkg: "com.example.game", partBytes: p.partBytes, gameBytes: size(obb),
	});
	assert.equal(p.partBytes, ["com.example.game.apk", "config.arm64_v8a.apk", "config.xxhdpi.apk"].reduce((a, n) => a + size(n), 0));
});
test("an old .xapk: no split_apks, the package's own .apk is the base", async () => {
	const p = await plan("a.xapk", [e("manifest.json", '{"package_name":"com.old.game"}'), e("com.old.game.apk"), e("Android/obb/com.old.game/main.3.com.old.game.obb")]);
	assert.deepEqual(p.parts.map((x) => x.name), ["0-com.old.game.apk"]);
	assert.equal(p.pkg, "com.old.game");
});

test("refused: no part for 64-bit ARM", async () => {
	await refused(plan("a.apks", [e("base.apk"), e("split_config.armeabi_v7a.apk"), e("split_config.x86.apk")]), REFUSE_CPU);
});
test("refused: no base APK", async () => {
	const noBase = JSON.stringify({ package_name: "com.example.game", split_apks: [{ file: "config.arm64_v8a.apk", id: "config.arm64_v8a" }] });
	await refused(plan("a.xapk", [e("manifest.json", noBase), e("config.arm64_v8a.apk")]), REFUSE_NO_BASE);
	await refused(plan("a.apks", [e("toc.pb"), e("splits/base-arm64_v8a.apk")]), REFUSE_NO_BASE);
	await refused(plan("a.xapk", [e("manifest.json", "{}"), e("a.apk"), e("b.apk")]), REFUSE_NO_BASE);
});
test("refused: an .apks for several Android versions", async () => {
	await refused(plan("a.apks", [e("toc.pb"), e("splits/base-master.apk"), e("splits/base-master_2.apk")]), REFUSE_VARIANTS);
});
test("refused: a part name or a game file name wasmdroid does not accept", async () => {
	await refused(plan("a.apkm", [e("base.apk"), e("split config.en.apk"), e("info.json", "{}")]), REFUSE_PART_NAME);
	for (const bad of ["Android/obb/com.example.game/../../evil.obb", "Android/obb/com.example.game/data.bin"])
		await refused(plan("a.xapk", [e("manifest.json", XAPK), ...xapkApks, e(bad)]), REFUSE_GAME_NAME);
});
test("refused: game data with a manifest that names no app; without game data the same manifest installs", async () => {
	const m = JSON.stringify({ package_name: "com.x;rm -rf" });
	await refused(plan("a.xapk", [e("manifest.json", m), e("base.apk"), e("Android/obb/x/main.1.x.y.obb")]), REFUSE_NO_PACKAGE);
	const p = await plan("a.xapk", [e("manifest.json", m), e("base.apk")]);
	assert.equal(p.pkg, undefined);
	assert.deepEqual(p.parts.map((x) => x.name), ["0-base.apk"]);
});
test("refused: a locked or packed part, an unreadable manifest, a part the manifest names that is missing", async () => {
	await refused(plan("a.apks", [e("base.apk", "x", { flags: 1 }), e("split_config.arm64_v8a.apk")]), damaged(LOCKED));
	await refused(plan("a.apks", [e("base.apk"), e("split_config.arm64_v8a.apk", "x", { method: 12 })]), damaged(PACKED));
	await refused(plan("a.xapk", [e("manifest.json", "{"), e("base.apk")]), damaged("its manifest.json cannot be read"));
	const gone = JSON.stringify({ package_name: "com.example.game", split_apks: [{ file: "gone.apk", id: "base" }] });
	await refused(plan("a.xapk", [e("manifest.json", gone), e("base.apk")]), damaged("a part its manifest.json names is missing"));
});
test("the copy and the name patterns", () => {
	assert.equal(damaged(NOT_ZIP), "This file is locked or damaged (it is not a zip file), so wasmdroid cannot read it.");
	assert.equal(gameNoRoom(2.5e9, 1.2e9), "This app and its game data need 2.5 GB, and the phone has 1.2 GB free.");
	assert.equal(REFUSE_AAB, "This is an .aab file, an upload format for app stores that phones cannot install. Get the app as an .apk, .apks, .xapk or .apkm file.");
	assert.equal(REFUSE_UNKNOWN, "This is not an app file wasmdroid can read (.apk, .apks, .xapk or .apkm).");
	assert.equal(REFUSE_CPU, "This app is built only for other phone CPUs: it has no part for 64-bit ARM (arm64-v8a).");
	assert.equal(REFUSE_NO_BASE, "This bundle has no base APK, so it cannot install.");
	assert.equal(REFUSE_VARIANTS, "This .apks holds the app for several Android versions, and wasmdroid cannot choose one. Make it for one device (bundletool's --connected-device or --device-spec).");
	assert.equal(REFUSE_PART_NAME, "This bundle has a part whose file name wasmdroid does not accept.");
	assert.equal(REFUSE_GAME_NAME, "This bundle's game data has a file name wasmdroid does not accept.");
	assert.equal(REFUSE_NO_PACKAGE, "This bundle's manifest.json does not name its app, so its game data has no place to go.");
	assert.ok(PART_NAME.test("0-base.apk") && !PART_NAME.test("0-a b.apk") && OBB_NAME.test("main.12.com.x.obb") && !OBB_NAME.test("data.bin") && PACKAGE_NAME.test("com.example.game") && !PACKAGE_NAME.test("com.x;rm"));
});

test("bundletool's universal set: universal.apk is the one part", async () => {
	const p = await plan("a.apks", [e("toc.pb"), e("universal.apk")]);
	assert.equal(p.format, "bundletool");
	assert.deepEqual(p.parts.map((x) => x.name), ["0-universal.apk"]);
});
test("a split that manifest.json lists twice is one part, counted once", async () => {
	const twice = JSON.stringify({ package_name: "com.example.game", split_apks: [{ file: "base.apk", id: "base" }, { file: "config.arm64_v8a.apk", id: "a" }, { file: "config.arm64_v8a.apk", id: "a" }] });
	const p = await plan("a.xapk", [e("manifest.json", twice), e("base.apk"), e("config.arm64_v8a.apk")]);
	assert.deepEqual(p.parts.map((x) => x.name), ["0-base.apk", "1-config.arm64_v8a.apk"]);
	assert.equal(p.partBytes, size("base.apk") + size("config.arm64_v8a.apk"));
});
test("the base is never taken for a CPU split by its file name", async () => {
	const m = JSON.stringify({ package_name: "com.x86.game", split_apks: [{ file: "com.x86.game.apk", id: "base" }, { file: "config.arm64_v8a.apk", id: "config.arm64_v8a" }] });
	const p = await plan("a.xapk", [e("manifest.json", m), e("com.x86.game.apk"), e("config.arm64_v8a.apk")]);
	assert.deepEqual(p.parts.map((x) => x.name), ["0-com.x86.game.apk", "1-config.arm64_v8a.apk"]);
	assert.deepEqual(p.left, []);
	const old = await plan("old.xapk", [e("manifest.json", '{"package_name":"com.x86.game"}'), e("com.x86.game.apk")]);
	assert.deepEqual(old.parts.map((x) => x.name), ["0-com.x86.game.apk"]);
});
test("refused: game data outside Android/obb/<package_name>/, or two game files with one name", async () => {
	const man = e("manifest.json", XAPK);
	for (const bad of ["Android/obb/other.pkg/main.12.com.example.game.obb", "Android/obb/main.12.com.example.game.obb", "Android/obb/com.example.game/sub/main.12.com.example.game.obb"])
		await refused(plan("a.xapk", [man, ...xapkApks, e(bad)]), REFUSE_GAME_NAME);
	await refused(plan("a.xapk", [man, ...xapkApks, e(OBB), e(OBB, "other")]), REFUSE_GAME_NAME);
	await refused(plan("a.xapk", [man, ...xapkApks, e(OBB), e("Android/obb/other.pkg/main.12.com.example.game.obb")]), REFUSE_GAME_NAME);
});
