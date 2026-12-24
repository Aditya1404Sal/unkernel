// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the wasmdroid visit plan (src/wasmdroid-visit.ts): the resolutions, each version's set a visit
// restores (and its gpu.json), the image's front, what a visit downloads, the old-save hold on the store's prune, the
// daily-limit time and how a server answer reads.
//
//   node --test web/test/wasmdroid-visit.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { Manifest, Served } from "../src/android-manifest.ts";
import { plainPlan, type SetPlan } from "../src/android-sets.ts";
import { savedGpuUrl } from "../src/wasmdroid-gpu-check.ts";
import type { StoreItem } from "../src/wasmdroid-store.ts";
import { VERSIONS, type AndroidVersion, type VersionFacts } from "../src/android-versions.ts";
import {
	LITE, RES, RES_ORDER, answerKind, defaultRestore, frontBytesOf, oldHoldAfter, pieceItems, pruneKeep, resOf, resOfDisplay, restingUntil, totalBytes, visitItems, visitKind,
	type OldHold,
} from "../src/wasmdroid-visit.ts";

const sha = (c: string) => c.repeat(64);

/** A distro header of `len` bytes (128 or 136): magic, version 1, length, size, prefetch, name, id, background. */
function header(len: 128 | 136, size: number, prefetch: number, background = 0): Uint8Array {
	const h = new Uint8Array(len), dv = new DataView(h.buffer);
	h.set(new TextEncoder().encode("KWDISTRO"));
	dv.setUint32(8, 1, true);
	dv.setUint32(12, len, true);
	dv.setBigUint64(16, BigInt(size), true);
	dv.setBigUint64(24, BigInt(prefetch), true);
	h.set(new TextEncoder().encode("lineage"), 32);
	h.set(new TextEncoder().encode("android-24"), 64);
	if (len === 136) dv.setBigUint64(128, BigInt(background), true);
	return h;
}

function served(front: { bytes: number; sha256: string } | null): Served {
	return {
		kernel: { url: "/_android/unkernel.wasm", size: 1000, sha256: sha("a"), buildId: "abc" },
		distro: { url: "/distros/android.erofs", size: 5000000, sha256: sha("b"), imageSha256: sha("b"), imageId: "android-24", front, pieces: [], remap: null, trace: false },
		gl: { virgl: { file: "virgl.wasm", size: 1, sha256: sha("1") }, glue: { file: "virgl.mjs", sha256: sha("2") } },
	};
}
const manifest = {
	snapshot: { file: "home.kwsnap.gz", encoding: "gzip", size: 300, rawSize: 900, sha256: sha("c") },
	data: { file: "data.kwsparse.gz", size: 20, sha256: sha("d") },
} as unknown as Manifest;
const PAGE = new URL("https://wasmdroid.dev/");
const MANIFEST = new URL("https://wasmdroid.dev/lineage/1080/4-dark/manifest.json");
const PLAIN = plainPlan(manifest, MANIFEST);

test("resOf: each of the four sizes, else 1080", () => {
	assert.equal(resOf(null), "1080");
	for (const r of ["480", "720", "1080", "1440"] as const) assert.equal(resOf(r), r);
	for (const bad of ["4k", "360", "", "1080p", " 720"]) assert.equal(resOf(bad), "1080", JSON.stringify(bad));
});
test("RES: every size is 16:9 and 360 dp wide", () => {
	assert.deepEqual(RES, {
		"480": { width: 480, height: 854, dpi: 213 },
		"720": { width: 720, height: 1280, dpi: 320 },
		"1080": { width: 1080, height: 1920, dpi: 480 },
		"1440": { width: 1440, height: 2560, dpi: 640 },
	});
	// Upwards, as the switch shows them.
	assert.deepEqual(RES_ORDER, ["480", "720", "1080", "1440"]);
	assert.deepEqual([...RES_ORDER].sort(), Object.keys(RES).sort());
	for (const r of RES_ORDER) {
		const { width, height, dpi } = RES[r];
		assert.ok(Math.abs(height - (width * 16) / 9) <= 1, `${r}: ${width}x${height} is 16:9`);
		const dp = (width * 160) / dpi;
		assert.equal(dp.toFixed(1), r === "480" ? "360.6" : "360.0", `${r}: ${dp} dp wide`);
	}
});
test("resOfDisplay: 720x1280 and 480x854 are sizes of the site", () => {
	assert.equal(resOfDisplay({ width: 720, height: 1280 }), "720");
	assert.equal(resOfDisplay({ width: 480, height: 854 }), "480");
	assert.equal(resOfDisplay({ width: 1080, height: 1920 }), "1080");
	assert.equal(resOfDisplay({ width: 1440, height: 2560 }), "1440");
	assert.equal(resOfDisplay({ width: 480, height: 853 }), null);
	assert.equal(resOfDisplay({ width: 1280, height: 720 }), null, "a landscape display is not one");
});
test("defaultRestore: 17 at each of its four sets → its URLs under /lineage/v12/17/", () => {
	assert.equal(defaultRestore("17", "1080", 4), "/lineage/v12/17/1080/set.json");
	assert.equal(defaultRestore("17", "1080", 8), "/lineage/v12/17/1080/set.json");
	assert.equal(defaultRestore("17", "1440", 4), "/lineage/v12/17/1440/set.json");
	assert.equal(defaultRestore("17", "1440", 8), "/lineage/v12/17/1440/set.json");
});
test("defaultRestore: 16 at 1440/4 → /lineage/v12/16/1440/set.json (15 at its own)", () => {
	assert.equal(defaultRestore("16", "1440", 4), "/lineage/v12/16/1440/set.json");
	assert.equal(defaultRestore("15", "1440", 4), "/lineage/v12/15/1440/set.json");
});
test("defaultRestore: 16 at 1080/4 → null (a fresh boot)", () => {
	assert.equal(defaultRestore("16", "1080", 4), null);
	assert.equal(defaultRestore("15", "1080", 4), null);
});
test("defaultRestore: 16 at 1440/8 → null (a fresh boot), and at 1080/8", () => {
	assert.equal(defaultRestore("16", "1440", 8), null);
	assert.equal(defaultRestore("16", "1080", 8), null);
	assert.equal(defaultRestore("15", "1440", 8), null);
});
test("defaultRestore: 720p and 480p restore their v12 sets at 4 CPUs and boot fresh at 8", () => {
	for (const v of ["15", "16", "17"] as const) {
		for (const res of ["720", "480"] as const) {
			assert.equal(defaultRestore(v, res, 4), `/lineage/v12/${v}/${res}/set.json`, `${v} ${res}/4`);
			assert.equal(defaultRestore(v, res, 8), null, `${v} ${res}/8`);
		}
		assert.equal(defaultRestore(v, "480", 4, "lite"), v === "17" ? "/lineage/v12/17/480-lite/set.json" : null, `${v} lite`);
	}
});
test("visitKind: lite=1 on a plain visit's address or a new tab's runs a lite phone on Android 17; 15 and 16 ignore it; a lite phone is 480p and 4 CPUs", () => {
	const q = (s: string) => new URLSearchParams(s);
	// A save script's dev page, a plain visit, and a new tab's lite (taken out of the address before this reads it).
	assert.equal(visitKind("17", q("android=17&fresh=1&wisp=ws://127.0.0.1:8487/&cpus=4&lite=1"), null), "lite");
	assert.equal(visitKind("17", q("lite=1"), null), "lite");
	assert.equal(visitKind("17", q(""), "lite"), "lite");
	// A new tab's kind is its own, whatever is left in the address.
	assert.equal(visitKind("17", q("lite=1"), "full"), "full");
	for (const v of ["15", "16"] as const) {
		assert.equal(visitKind(v, q("lite=1"), null), "full", v);
		assert.equal(visitKind(v, q(""), "lite"), "full", v);
	}
	for (const s of ["", "lite=0", "lite=true", "lite=", "lite=1x", "Lite=1"]) assert.equal(visitKind("17", q(s), null), "full", s);
	assert.deepEqual(LITE, { android: "17", res: "480", cpus: 4 });
	assert.deepEqual(RES[LITE.res], { width: 480, height: 854, dpi: 213 });
});

test("defaultRestore: a lite pick restores the version's liteSet, and boots fresh while it is null", () => {
	const LITE = "/lineage/v12/17/480-lite/set.json";
	const with17 = (f: Partial<VersionFacts>): Record<AndroidVersion, VersionFacts> => ({ ...VERSIONS, "17": { ...VERSIONS["17"], ...f } });
	const lite = with17({ saved: [...VERSIONS["17"].saved, "480-4-lite"], liteSet: LITE });
	assert.equal(defaultRestore("17", "480", 4, "lite", lite), LITE);
	assert.equal(defaultRestore("17", "480", 8, "lite", lite), null, "lite has 4 CPUs only");
	assert.equal(defaultRestore("17", "480", 4, "full", lite), "/lineage/v12/17/480/set.json", "a full pick is not lite's set");
	assert.equal(defaultRestore("17", "1080", 4, "lite", lite), null, "lite runs at 480p");
	assert.equal(defaultRestore("17", "480", 4, "lite", with17({ saved: [...VERSIONS["17"].saved, "480-4-lite"], liteSet: null })), null, "no lite set yet");
	assert.equal(defaultRestore("17", "480", 4, "lite", with17({ saved: VERSIONS["17"].saved.filter((s) => s !== "480-4-lite"), liteSet: LITE })), null, "a set it does not list");
	assert.equal(VERSIONS["17"].liteSet, LITE);
	// A full pick is the version's set of that size, as before.
	assert.equal(defaultRestore("17", "1080", 4, "full", lite), "/lineage/v12/17/1080/set.json");
});
test("savedGpuUrl: each version's gpu.json", () => {
	assert.equal(savedGpuUrl("17"), "/lineage/v12/17/gpu.json");
	assert.equal(savedGpuUrl("16"), "/lineage/v12/16/gpu.json");
	assert.equal(savedGpuUrl("15"), "/lineage/v12/15/gpu.json");
});
test("frontBytesOf: the prefetch, else 0", () => {
	assert.equal(frontBytesOf(header(136, 5000000, 1000, 4000), 5000000), 1000);
	assert.equal(frontBytesOf(header(136, 5000000, 1000, 0), 5000000), 1000);
	assert.equal(frontBytesOf(header(128, 5000000, 2000), 5000000), 2000);
	assert.equal(frontBytesOf(header(128, 5000000, 0), 5000000), 0);
	assert.equal(frontBytesOf(new Uint8Array(136), 5000000), 0);
	assert.equal(frontBytesOf(header(136, 5000000, 1000, 4000), 1), 0);
});
test("pieceItems: one item per piece, in image order", () => {
	const s = served({ bytes: 1000, sha256: sha("e") });
	s.distro.pieces = [{ offset: 1000, bytes: 3000, sha256: sha("f") }, { offset: 4000, bytes: 1000, sha256: sha("9") }];
	const items = pieceItems(s, PAGE);
	assert.deepEqual(items, [
		{ key: "piece-1000", url: "https://wasmdroid.dev/distros/android.erofs", bytes: 3000, sha256: sha("f"), range: { start: 1000, end: 4000 } },
		{ key: "piece-4000", url: "https://wasmdroid.dev/distros/android.erofs", bytes: 1000, sha256: sha("9"), range: { start: 4000, end: 5000 } },
	]);
	assert.ok(!visitItems(s, PLAIN, PAGE).some((i) => i.key.startsWith("piece")));
});
test("pieceItems: none without pieces", () => {
	assert.deepEqual(pieceItems(served(null), PAGE), []);
});
test("visitItems: the four items with the manifest's sizes and SHA-256s", () => {
	const items = visitItems(served({ bytes: 4000, sha256: sha("e") }), PLAIN, PAGE);
	assert.deepEqual(items, [
		{ key: "kernel", url: "https://wasmdroid.dev/_android/unkernel.wasm", bytes: 1000, sha256: sha("a") },
		{ key: "snapshot", url: "https://wasmdroid.dev/lineage/1080/4-dark/home.kwsnap.gz", bytes: 300, sha256: sha("c") },
		{ key: "data", url: "https://wasmdroid.dev/lineage/1080/4-dark/data.kwsparse.gz", bytes: 20, sha256: sha("d") },
		{ key: "front", url: "https://wasmdroid.dev/distros/android.erofs", bytes: 4000, sha256: sha("e"), range: { start: 0, end: 4000 } },
	]);
	assert.equal(totalBytes(items), 1000 + 300 + 20 + 4000);
});
test("visitItems: no front item without a front", () => {
	const items = visitItems(served(null), PLAIN, PAGE);
	assert.deepEqual(items.map((i) => i.key), ["kernel", "snapshot", "data"]);
	assert.equal(totalBytes(items), 1320);
});
test("visitItems lists the kernel, the plan's set and data, and the front", () => {
	const it = (key: string, bytes: number, c: string): StoreItem => ({ key, url: `https://wasmdroid.dev/lineage/v9/${key}`, bytes, sha256: sha(c) });
	const plan: SetPlan = {
		kind: "diff", set: it("diff-1080-4-1080-8", 70, "1"), base: { ...it("full-1080-4", 190, "2"), pages: 9 },
		data: it("data-1080-8", 6, "3"), temp: { key: "switch", url: "", bytes: 0, sha256: sha("4") },
	};
	const items = visitItems(served({ bytes: 4000, sha256: sha("e") }), plan, PAGE);
	assert.deepEqual(items.map((i) => i.key), ["kernel", "diff-1080-4-1080-8", "data-1080-8", "front"]);
	assert.equal(items[1], plan.set);
	assert.equal(items[2], plan.data);
	assert.equal(totalBytes(items), 1000 + 70 + 6 + 4000);
	const full: SetPlan = { kind: "full", set: { ...it("full-1080-8", 190, "5"), pages: 9 } as StoreItem, data: plan.data };
	assert.deepEqual(visitItems(served(null), full, PAGE).map((i) => i.key), ["kernel", "full-1080-8", "data-1080-8"]);
});
test("oldHoldAfter for each event from each state", () => {
	const states: OldHold[] = ["none", "pending", "update"];
	const after: Record<Parameters<typeof oldHoldAfter>[1], (was: OldHold) => OldHold> = {
		"found-other": () => "pending",
		"choice-update": () => "update",
		"choice-gone": () => "none",
		"choice-continue": () => "none",
		"list-failed": (was) => was,
		"start-new": () => "none",
		"deleted": () => "none",
	};
	for (const was of states)
		for (const [ev, want] of Object.entries(after) as [Parameters<typeof oldHoldAfter>[1], (w: OldHold) => OldHold][])
			assert.equal(oldHoldAfter(was, ev), want(was), `${was} + ${ev}`);
});
test("pruneKeep is null while pending or update", () => {
	const keep: StoreItem[] = [{ key: "kernel", url: "https://wasmdroid.dev/k", bytes: 1, sha256: sha("a") }];
	assert.equal(pruneKeep(keep, "none"), keep);
	assert.equal(pruneKeep(keep, "pending"), null);
	assert.equal(pruneKeep(keep, "update"), null);
});
test("restingUntil: 23:59:30 UTC gives the next day's 00:00 UTC", () => {
	assert.equal(restingUntil(new Date("2026-12-05T23:59:30Z")).toISOString(), "2026-12-06T00:00:00.000Z");
	assert.equal(restingUntil(new Date("2026-12-31T00:00:00Z")).toISOString(), "2027-01-01T00:00:00.000Z");
});
test("answerKind: a thrown error, a missing marker, and the statuses", () => {
	const mark = { "x-wasmdroid": "1" };
	assert.equal(answerKind(new TypeError("Failed to fetch")), "network");
	assert.equal(answerKind(new Response("", { status: 429 })), "resting");
	assert.equal(answerKind(new Response("", { status: 403 })), "failed");
	assert.equal(answerKind(new Response("", { status: 502 })), "failed");
	assert.equal(answerKind(new Response("", { status: 200 })), "failed");
	assert.equal(answerKind(new Response("", { status: 200, headers: mark })), "ok");
	assert.equal(answerKind(new Response("", { status: 206, headers: mark })), "ok");
	assert.equal(answerKind(new Response(null, { status: 304, headers: mark })), "ok");
	assert.equal(answerKind(new Response("", { status: 403, headers: mark })), "forbidden");
	assert.equal(answerKind(new Response("", { status: 500, headers: mark })), "failed");
});
test("answerKind: without the marker, 429 or Cloudflare's 1027 page is resting; any other status is a failure", () => {
	assert.equal(answerKind(new Response("", { status: 503 }), "error code: 1027"), "resting");
	assert.equal(answerKind(new Response("", { status: 503 }), "bad gateway"), "failed");
	assert.equal(answerKind(new Response("", { status: 429 }), "anything"), "resting");
	assert.equal(answerKind(new Response("", { status: 503, headers: { "x-wasmdroid": "1" } }), "error code: 1027"), "failed");
});

