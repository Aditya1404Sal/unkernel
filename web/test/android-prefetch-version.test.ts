// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Save and switch's early download (src/android-prefetch-version.ts): the picked version's first-visit files (kernel,
// set, data disk, image front) into its store under its store lock and one-tab lock, skipped while another tab holds
// either, where the store would be memory only, or without room for the save and it both; an abort stops it and keeps
// what was stored. And the set that visit restores (switchSet). The store is the real OPFS store over an in-memory
// root; the locks are fake-locks'; the sets index is a stubbed fetch.
//
//   node --test web/test/android-prefetch-version.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Served } from "../src/android-manifest.ts";
import { prefetchVersion, switchSet, type PrefetchOptions } from "../src/android-prefetch-version.ts";
import { SETS_FORMAT } from "../src/android-sets.ts";
import { VERSIONS, lockOf, type AndroidVersion, type VersionFacts } from "../src/android-versions.ts";
import { holdStore, storeLock } from "../src/phone-locks.ts";
import { openStore, type StoreItem } from "../src/wasmdroid-store.ts";
import { fakeLocks, heldNow, hold, settle } from "./fake-locks.ts";
import { fakeOpfs } from "./fake-opfs.ts";

const PAGE = new URL("https://wasmdroid.dev/v10/");
const SETS_URL = "https://wasmdroid.dev/lineage/v12/16/sets.json";
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bytes = (n: number, fill: number) => new Uint8Array(new ArrayBuffer(n)).fill(fill);
/** 16's first-visit files by store key. */
const FILES: Record<string, Uint8Array<ArrayBuffer>> = { "kernel": bytes(100, 1), "full-1440-4": bytes(300, 2), "data-1440-4": bytes(50, 3), "front": bytes(200, 4) };
const TOTAL = 650;
const served: Served = {
	kernel: { url: "kernel.wasm", size: 100, sha256: sha(FILES.kernel!), buildId: "6d76af28e3c0" },
	distro: { url: "/files/android16.img", size: 4096, sha256: "0".repeat(64), imageSha256: "0".repeat(64), imageId: null, front: { bytes: 200, sha256: sha(FILES.front!) }, pieces: [], remap: null, trace: false },
	gl: { virgl: { file: "virgl.wasm", size: 1, sha256: "1".repeat(64) }, glue: { file: "virgl.mjs", sha256: "2".repeat(64) } },
};
const SETS = {
	format: SETS_FORMAT,
	sets: {
		"1440-4": {
			manifest: "1440/light/manifest.json",
			full: { file: "1440/full.kwpset", size: 300, sha256: sha(FILES["full-1440-4"]!), pages: 1 },
			data: { file: "1440/data.kwsparse.gz", size: 50, sha256: sha(FILES["data-1440-4"]!) },
		},
	},
	diffs: [],
};

/** The sets index answered at SETS_URL for the test's length; nothing else is fetched. */
function stubSets(t: { after(f: () => void): void }) {
	const real = globalThis.fetch;
	globalThis.fetch = (async (u: string | URL | Request) => {
		assert.equal(String(u), SETS_URL);
		return new Response(JSON.stringify(SETS), { status: 200, headers: { "content-type": "application/json" } });
	}) as typeof fetch;
	t.after(() => (globalThis.fetch = real));
}

/** A file's answer as the Worker gives it: a range (the front) as a 206. */
const answer = (it: StoreItem) => new Response(FILES[it.key], { status: it.range ? 206 : 200, headers: { "x-wasmdroid": "1" } });
const judge = (r: Response) => (r.ok ? "ok" as const : "failed" as const);
/** An answer that never comes: its request ends with the abort of `signal`. */
const never = (signal: AbortSignal) => new Promise<Response>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));

const options = (o: Partial<PrefetchOptions> & Pick<PrefetchOptions, "locks" | "get">): PrefetchOptions =>
	({ page: PAGE, signal: new AbortController().signal, onProgress: () => {}, served, set: "1440-4", judge, root: fakeOpfs().root, saveNeed: 0, room: async () => 1e12, ...o });

test("prefetchVersion: gets the first visit's files into the version's store under its store lock and lockOf", async (t) => {
	stubSets(t);
	const locks = fakeLocks(), seen: Array<[number, number]> = [], { root } = fakeOpfs();
	const asked: string[] = [];
	const out = await prefetchVersion("16", options({
		locks, root, onProgress: (got, total) => seen.push([got, total]),
		get: async (it) => {
			assert.deepEqual(await heldNow(locks), ["kwdisk:android16 exclusive", "wasmdroid.store:16 exclusive"], "no other tab on 16");
			asked.push(it.key);
			return answer(it);
		},
	}));
	assert.equal(out, "done");
	assert.deepEqual(asked.sort(), ["data-1440-4", "front", "full-1440-4", "kernel"]);
	assert.deepEqual(seen[0], [0, TOTAL]);
	assert.deepEqual(seen.at(-1), [TOTAL, TOTAL]);
	const store = await openStore("16", root);
	for (const key of Object.keys(FILES)) assert.equal(await store.has({ key, url: "", bytes: FILES[key]!.length, sha256: sha(FILES[key]!) }), true, key);
	assert.deepEqual(await heldNow(locks), [], "the locks go with the download");
});

test("prefetchVersion: skips while another tab holds the version's store lock or lockOf", async (t) => {
	stubSets(t);
	const asked: string[] = [];
	const get = async (it: StoreItem) => (asked.push(it.key), answer(it));
	// A v11 tab runs a phone of 16 (its store hold).
	const v11 = fakeLocks();
	await hold(v11, storeLock("16"), "shared");
	assert.equal(await prefetchVersion("16", options({ locks: v11, get })), "skipped");
	// A /v10/ tab runs 16.
	const v10 = fakeLocks();
	await hold(v10, lockOf("16"));
	assert.equal(await prefetchVersion("16", options({ locks: v10, get })), "skipped");
	assert.deepEqual(asked, [], "nothing fetched while another tab runs 16");
	assert.deepEqual(await heldNow(v10), ["kwdisk:android16 exclusive"], "nothing of its own held after");
});

test("holdStore: beside a prefetch of v, the shared hold comes when it ends", async (t) => {
	stubSets(t);
	const locks = fakeLocks(), stop = new AbortController(), { root } = fakeOpfs();
	let fetching = () => {};
	const started = new Promise<void>((r) => (fetching = r));
	const prefetch = prefetchVersion("16", options({ locks, root, signal: stop.signal, get: (_it, signal) => (fetching(), never(signal)) }));
	await started;
	let got = false;
	const store = holdStore({ locks, v: "16", prune: async () => assert.fail("pruned under a download") }).then((h) => ((got = true), h));
	await settle();
	assert.equal(got, false, "the shared hold waits for the download");
	stop.abort(new Error("cancelled"));
	assert.equal(await prefetch, "stopped");
	const h = await store;
	assert.equal(h.pruned, false);
	assert.deepEqual(await heldNow(locks), ["wasmdroid.store:16 shared"]);
	h.release();
});

test("prefetchVersion: skipped where the store would be memory only (the next page fetches its own)", async (t) => {
	stubSets(t);
	const refused = { async getDirectoryHandle() { throw new Error("refused"); } } as unknown as FileSystemDirectoryHandle;
	const asked: string[] = [];
	const out = await prefetchVersion("16", options({ locks: fakeLocks(), root: refused, get: async (it) => (asked.push(it.key), answer(it)) }));
	assert.equal(out, "skipped");
	assert.deepEqual(asked, []);
});

test("prefetchVersion: stopped on abort, files fetched so far stay", async (t) => {
	stubSets(t);
	const locks = fakeLocks(), stop = new AbortController(), { root, tree } = fakeOpfs();
	const kernel = `kernel-${sha(FILES.kernel!).slice(0, 16)}.bin`;
	const run = prefetchVersion("16", options({
		locks, root, signal: stop.signal,
		get: (it, signal) => (it.key === "kernel" ? Promise.resolve(answer(it)) : never(signal)),
	}));
	// The kernel lands while the other files wait.
	for (let i = 0; i < 1000 && !(tree.get("wasmdroid-16") as Map<string, unknown> | undefined)?.has(kernel); i++) await new Promise((r) => setImmediate(r));
	stop.abort(new Error("cancelled"));
	assert.equal(await run, "stopped");
	const store = await openStore("16", root);
	assert.equal(await store.has({ key: "kernel", url: "", bytes: 100, sha256: sha(FILES.kernel!) }), true, "the kernel stays");
	assert.equal(await store.has({ key: "full-1440-4", url: "", bytes: 300, sha256: sha(FILES["full-1440-4"]!) }), false);
	assert.deepEqual(await heldNow(locks), [], "the locks go at the stop");
});

test("prefetchVersion: a refused file fails it", async (t) => {
	stubSets(t);
	const out = await prefetchVersion("16", options({ locks: fakeLocks(), get: async (it) => (it.key === "front" ? new Response("", { status: 500 }) : answer(it)) }));
	assert.equal(out, "failed");
});

test("prefetchVersion: skipped without room for the save and the download both; started with room for both", async (t) => {
	stubSets(t);
	const asked: string[] = [], { root } = fakeOpfs();
	const get = async (it: StoreItem) => (asked.push(it.key), answer(it));
	const SAVE = 1000;
	assert.equal(await prefetchVersion("16", options({ locks: fakeLocks(), root, get, saveNeed: SAVE, room: async () => SAVE + TOTAL - 1 })), "skipped");
	assert.deepEqual(asked, [], "nothing fetched: the save keeps its room");
	assert.equal(await prefetchVersion("16", options({ locks: fakeLocks(), root, get, saveNeed: SAVE, room: async () => null })), "skipped", "no estimate");
	assert.deepEqual(asked, []);
	assert.equal(await prefetchVersion("16", options({ locks: fakeLocks(), root, get, saveNeed: SAVE, room: async () => SAVE + TOTAL })), "done");
	assert.equal(asked.length, 4);
	// Files stored already need no room.
	assert.equal(await prefetchVersion("16", options({ locks: fakeLocks(), root, get, saveNeed: SAVE, room: async () => SAVE })), "done");
	assert.equal(asked.length, 4, "nothing fetched again");
});

test("switchSet: larger Full phones need no set, a switch to Lite still gets its own", () => {
	const stored = { res: "1080", cpus: null } as const;
	for (const mib of [3072, 4096]) {
		assert.equal(switchSet("17", stored, 4, VERSIONS, "full", mib), null);
		assert.equal(switchSet("16", stored, 4, VERSIONS, "lite", mib), null);
		assert.equal(switchSet("17", stored, 4, VERSIONS, "lite", mib), "480-4-lite");
	}
});

test("switchSet: the stored Screen and CPUs where the version has a set of them, else 1440p with 4 (15 and 16 at 1080p); as many CPUs as this machine runs", () => {
	assert.equal(switchSet("16", { res: "1080", cpus: "8" }, 16), "1440-4", "16 has no 1080p set: 1440p with 4 CPUs");
	assert.equal(switchSet("15", { res: "1080", cpus: null }, 16), "1440-4");
	assert.equal(switchSet("17", { res: "1440", cpus: "8" }, 16), "1440-8");
	assert.equal(switchSet("17", { res: "1080", cpus: "8" }, 4), "1080-4", "8 CPUs are more than 4 cores");
	assert.equal(switchSet("17", { res: "1080", cpus: null }, 16), "1080-4");
	// 720p and 480p have their sets on every version.
	assert.equal(switchSet("17", { res: "480", cpus: null }, 16), "480-4");
	assert.equal(switchSet("16", { res: "720", cpus: "4" }, 16), "720-4");
});

test("switchSet: with three sets 15 and 16 keep a small size, and 1080p or 8 CPUs go to their 1440p set", () => {
	const v12: Record<AndroidVersion, VersionFacts> = {
		"15": { ...VERSIONS["15"], set: { ...VERSIONS["15"].set, "720": "/lineage/v12/15/720/set.json", "480": "/lineage/v12/15/480/set.json" }, saved: ["1440-4", "720-4", "480-4"] },
		"16": { ...VERSIONS["16"], set: { ...VERSIONS["16"].set, "720": "/lineage/v12/16/720/set.json", "480": "/lineage/v12/16/480/set.json" }, saved: ["1440-4", "720-4", "480-4"] },
		"17": { ...VERSIONS["17"], set: { ...VERSIONS["17"].set, "720": "/lineage/v12/17/720/set.json", "480": "/lineage/v12/17/480/set.json" }, saved: [...VERSIONS["17"].saved, "720-4", "480-4"] },
	};
	assert.equal(switchSet("16", { res: "480", cpus: null }, 16, v12), "480-4");
	assert.equal(switchSet("15", { res: "720", cpus: "4" }, 16, v12), "720-4");
	assert.equal(switchSet("16", { res: "1080", cpus: null }, 16, v12), "1440-4", "no fresh 1080p boot after a switch");
	assert.equal(switchSet("16", { res: "720", cpus: "8" }, 16, v12), "1440-4");
	assert.equal(switchSet("17", { res: "720", cpus: "8" }, 16, v12), "1080-4", "17 has no 8-CPU small set");
	assert.equal(switchSet("17", { res: "480", cpus: "4" }, 16, v12), "480-4");
});

test("switchSet: a stored Lite on 17 is its lite set; 15 and 16 stay full", () => {
	assert.equal(switchSet("17", { res: "1080", cpus: "8" }, 16, VERSIONS, "lite"), "480-4-lite", "lite's own screen and CPUs, whatever is stored");
	assert.equal(switchSet("17", { res: "1080", cpus: "8" }, 16, VERSIONS, "full"), "1080-8");
	assert.equal(switchSet("16", { res: "720", cpus: "4" }, 16, VERSIONS, "lite"), "720-4", "16 always runs full");
	assert.equal(switchSet("15", { res: "1080", cpus: null }, 16, VERSIONS, "lite"), "1440-4");
	const none: Record<AndroidVersion, VersionFacts> = { ...VERSIONS, "17": { ...VERSIONS["17"], saved: VERSIONS["17"].saved.filter((s) => s !== "480-4-lite") } };
	assert.equal(switchSet("17", { res: "480", cpus: null }, 16, none, "lite"), null, "no lite set: a fresh boot");
});
