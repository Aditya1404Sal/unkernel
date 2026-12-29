// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Phone row's rules (src/wasmdroid-kind.ts): which versions have the row, the stored choice, the sizes Lite leaves
// on, what a size press stores, what a continued phone stores of its own kind, and the pick's reload.
//
//   node --test web/test/wasmdroid-kind.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { KIND_KEY, hasPhoneRow, kindCpus, pickKind, resPress, sizeOff, storedKind } from "../src/wasmdroid-kind.ts";
import { savedCpus } from "../src/android-manifest.ts";
import { saveManifest } from "./save-manifest.ts";
import { visitKind } from "../src/wasmdroid-visit.ts";
import { KIND_LITE, KIND_NOTE_FULL, KIND_NOTE_LITE, LITE_SCREEN_NOTE } from "../src/wasmdroid-text.ts";

test("kind: only Android 17 has a Phone row, Full or Lite; Lite fixes 480p and 4 CPUs and shows the other sizes off with \"Lite always runs at 480p.\"", async () => {
	assert.deepEqual((["15", "16", "17"] as const).map(hasPhoneRow), [false, false, true]);
	assert.equal(KIND_LITE, "Lite");
	assert.equal(LITE_SCREEN_NOTE, "Lite always runs at 480p.");
	// The sizes off: every size but 480p while Lite is on; none while Full is.
	assert.deepEqual((["480", "720", "1080", "1440"] as const).map((r) => sizeOff("lite", r)), [false, true, true, true]);
	assert.deepEqual((["480", "720", "1080", "1440"] as const).map((r) => sizeOff("full", r)), [false, false, false, false]);
	// A size press while Lite is on changes nothing; with Full it is the press.
	assert.equal(resPress("lite", "1440"), null);
	assert.equal(resPress("lite", "480"), "480");
	assert.equal(resPress("full", "720"), "720");
	// The CPUs: LITE's 4 alone under Lite (the selector shows 4, disabled: one count), a fresh boot's offer under Full.
	assert.deepEqual(kindCpus("lite", [4, 8]), [4]);
	assert.deepEqual(kindCpus("full", [4, 8]), [4, 8]);
	assert.deepEqual(kindCpus("full", [4]), [4]);
	// A continued lite phone offers its 4 alone, also on a Full visit of an 8-core computer.
	const lite = saveManifest({ variant: "lite", cpus: 4, display: { width: 480, height: 854, dpi: 213 } });
	assert.deepEqual(savedCpus(lite, kindCpus("lite", [4, 8]), 8).offered, [4]);
	assert.deepEqual(savedCpus(saveManifest({ cpus: 4 }), kindCpus("full", [4, 8]), 8).offered, [4, 8]);
	// The page offers them so: a lite visit's fresh boot, and a continued phone by its own kind.
	const { readFileSync } = await import("node:fs");
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.ok(page.includes("const bootOffered = kindCpus(visitVariant, cpusOffered(CPU_COUNTS, cpuWish.cores));"));
	assert.ok(page.includes("cpus = savedCpus(m, kindCpus(variantOf(m), bootOffered), cpuWish.cores);"));
});

test("kind: the choice is kept (localStorage wasmdroid.kind) and another version ignores it", () => {
	assert.equal(KIND_KEY, "wasmdroid.kind");
	assert.deepEqual(["lite", "full", null, "", "LITE", "half"].map(storedKind), ["lite", "full", "full", "full", "full", "full"]);
	const q = (s: string) => new URLSearchParams(s);
	assert.equal(visitKind("17", q(""), null, "lite"), "lite", "the stored choice");
	assert.equal(visitKind("17", q("lite=1"), null, "full"), "lite", "lite=1 on the address wins over it");
	assert.equal(visitKind("17", q(""), null, "full"), "full");
	assert.equal(visitKind("17", q(""), "full", "lite"), "full", "a new tab's kind is its own");
	for (const v of ["15", "16"] as const) assert.equal(visitKind(v, q("lite=1"), null, "lite"), "full", v);
	assert.equal(visitKind("17", q(""), null), "full", "no stored choice");
});

test("kind: a continued phone of the other kind (a lite file under a stored Full 1440p) leaves the stored kind and size as they were; the page shows the kind it runs", async () => {
	const { readFileSync } = await import("node:fs");
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
	const enter = page.slice(page.indexOf("function enterPhone("), page.indexOf("\n}\n", page.indexOf("function enterPhone(")));
	assert.ok(enter.includes("phoneKind = variant;") && enter.includes("uiKind(variant);"), "the running phone's kind, for the page's own cards and links");
	assert.ok(!enter.includes("localStorage"), "no choice of the person's is written");
	// The stored kind is read once (the visit's), and only the Phone row's pick writes it (pickKind); the size only the Screen switch and a link's set.
	assert.deepEqual(page.match(/\bKIND_KEY\b/g), ["KIND_KEY", "KIND_KEY"], "its import and the visit's read");
	assert.ok(page.includes("storedKind(readStored(KIND_KEY))"));
	assert.deepEqual(page.match(/localStorage\.setItem\(RES_KEY, [^)]*\)/g), ["localStorage.setItem(RES_KEY, linkSet.res)", "localStorage.setItem(RES_KEY, res)"]);
});

test("kind: the pick stores the choice and reloads without lite=1, restore and cpus, start and fresh as written; the same kind or a write in progress does nothing", () => {
	const mem = new Map<string, string>();
	const local = { setItem: (k: string, v: string) => void mem.set(k, v), getItem: (k: string) => mem.get(k) ?? null };
	const loads: string[] = [];
	const seams = (kind: "full" | "lite", writing = false) => ({ local, reload: (h: string) => void loads.push(h), href: "https://x.test/v12/?android=17&lite=1&wisp=0&cpus=4&restore=/a/set.json&fresh=1&start=0", current: kind, writing: () => writing });
	assert.equal(pickKind("lite", seams("lite")), false);
	assert.equal(pickKind("full", seams("lite", true)), false);
	assert.deepEqual([mem.size, loads.length], [0, 0]);
	assert.equal(pickKind("full", seams("lite")), true);
	assert.equal(mem.get(KIND_KEY), "full");
	assert.deepEqual(loads, ["/v12/?wisp=0&fresh=1&start=0&android=17"], "the dev page's start=0 still holds the boot");
});

test("kind: without storage a Lite pick reloads with lite=1, so the reload runs Lite; a Full pick reloads without it", () => {
	const loads: string[] = [];
	const local = { setItem: () => { throw new Error("storage refused"); } };
	const seams = (current: "full" | "lite") => ({ local, reload: (h: string) => void loads.push(h), href: "https://x.test/v12/?android=17&wisp=0&start=0", current, writing: () => false });
	assert.equal(pickKind("lite", seams("full")), true);
	assert.equal(pickKind("full", seams("lite")), true);
	assert.deepEqual(loads, ["/v12/?wisp=0&start=0&android=17&lite=1", "/v12/?wisp=0&start=0&android=17"]);
});

test("kind: Lite is New phone's 17 L item (#kind-lite) in the version list, 17 the full phone, with the kind's note", async () => {
	const { readFileSync } = await import("node:fs");
	const src = readFileSync(new URL("../src/components/android/AndroidSwitch.tsx", import.meta.url), "utf8");
	for (const s of ['<Item id="kind-lite" v="17" kind="lite"', '<Item id="android-17" v="17" kind="full"', "KIND_NOTE_FULL", "KIND_NOTE_LITE", "hasPhoneRow"]) assert.ok(src.includes(s), s);
	assert.ok(!src.includes('id="kind-full"'), "17 is the full phone's item");
	assert.equal(KIND_NOTE_FULL, "2 GB for Android. Lite gives it 1.5 GB.");
	assert.equal(KIND_NOTE_LITE, "1.5 GB, Android's low-memory mode. Big apps close sooner in the background.");
});

test("kind: a switch that is off dims whole, its checked item too (the Android and Phone rows while a share is pending, as v11's)", async () => {
	const { readFileSync } = await import("node:fs");
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.ok(css.includes(".android-seg-item:disabled { opacity: .5; cursor: default; }"));
	assert.doesNotMatch(css, /\[aria-checked="true"\]:disabled/, "no rule keeps a checked item bright while its switch is off");
});
