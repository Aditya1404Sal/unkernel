// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Save my phone without a DOM: why a press is refused (android-cpus.ts saveBlocker), when a save asks before it
// replaces the browser's saved phone (saved-phone.ts replaceNeeded; android-ui.ts askReplace), and the save itself
// (android-gpu.ts savePhone) on a fake machine, an in-memory OPFS and in-process pool workers: the pieces made from the
// paused memory in place, the phone going on, the files and the manifest in the browser's folder, the room refusal
// that writes nothing, and a failed save that leaves the previous one. And Continue (android-gpu.ts continuePhone): the
// saved machine back from the browser's pieces, the refusals before anything runs, and a failure that keeps the save. And a
// save into Blobs (wasmdroid-file.ts blobSave: the room line's copy), loaded as a file into another browser and continued.
//
//   node --test web/test/android-save.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { newSnapshotMemory, type KernelSnapshot, type SnapshotOptions } from "../../js/core/snapshot.ts";
import { decodeHead, decodePieceInto } from "../../js/core/snapshot-pieces.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import { saveBlocker } from "../src/android-cpus.ts";
import { NoRoom, continuePhone, savePhone, type AndroidGpuFacts } from "../src/android-gpu.ts";
import { NotRestored, checkSaveManifest, notRestored, restoreTwice, type LookSeen, type SaveManifest } from "../src/android-manifest.ts";
import { androidUi, answerReplace, askReplace } from "../src/android-ui.ts";
import { readSaved, replaceNeeded } from "../src/saved-phone.ts";
import { handlePiece, replyTransfer, type PieceJob, type PieceReply } from "../src/save-pool-worker.ts";
import { phoneGpuFacts, savedGpuOf } from "../src/wasmdroid-gpu-check.ts";
import { parseSavedGpu, type GpuCheck, type SavedGpu } from "../src/wasmdroid-report.ts";
import { FINGER_DOWN, SAVE_NOT_HOME, SAVE_RUNNING, coresNote, roomLine } from "../src/wasmdroid-text.ts";
import { blobSave, loadFile, readFile } from "../src/wasmdroid-file.ts";
import { fakeOpfs } from "./fake-opfs.ts";
import { saveManifest } from "./save-manifest.ts";

const CHUNK = 65536, PAGE = 4096;
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

test("save refusals", () => {
	const clear = { home: true, fingerDown: false, saving: false };
	assert.equal(saveBlocker(clear), undefined);
	assert.equal(saveBlocker({ ...clear, home: false }), SAVE_NOT_HOME);
	assert.equal(SAVE_NOT_HOME, "Android is not at the home screen yet; try again when it is");
	assert.equal(saveBlocker({ ...clear, installing: "x.apk" }), "an APK install runs (x.apk); try again when it is done");
	assert.equal(saveBlocker({ ...clear, fingerDown: true }), FINGER_DOWN);
	assert.equal(FINGER_DOWN, "a finger is down on the screen: lift it, then save");
	assert.equal(saveBlocker({ ...clear, saving: true }), SAVE_RUNNING);
	assert.equal(SAVE_RUNNING, "a save runs; try again when it is done");
	assert.equal(saveBlocker({ ...clear, lookWaits: "the image's look service is applying the dark look" }),
		"Android's look is not in place yet (the image's look service is applying the dark look); try again when it is");
	// A save that runs answers first; then the home screen.
	assert.equal(saveBlocker({ home: false, installing: "x.apk", fingerDown: true, saving: true }), SAVE_RUNNING);
	assert.equal(saveBlocker({ home: false, installing: "x.apk", fingerDown: true, saving: false }), SAVE_NOT_HOME);
	assert.equal(saveBlocker({ ...clear, lookWaits: "" }), undefined, "an empty wait is none");
});

test("same phone re-saves without a question", () => {
	assert.equal(replaceNeeded(null, "p"), false);
	assert.equal(replaceNeeded(saveManifest({ phoneId: "p" }), "p"), false);
	assert.equal(replaceNeeded(saveManifest({ phoneId: "q" }), "p"), true);
});

test("askReplace opens the question in the store; answerReplace answers it; a second question answers the first no", async () => {
	const first = askReplace("today 14:02");
	assert.equal(androidUi.get().replaceAsk?.when, "today 14:02");
	const second = askReplace("yesterday 09:00");
	assert.equal(await first, false);
	assert.equal(androidUi.get().replaceAsk?.when, "yesterday 09:00");
	answerReplace(true);
	assert.equal(await second, true);
	assert.equal(androidUi.get().replaceAsk, null);
	answerReplace(false); // nothing open: nothing happens
});

test("savedGpuOf: the capsets a fresh boot's guest got, as gpu.json holds them", () => {
	// The first words of the site's gpu.json capsets (lowercase hex, two digits a byte), from the renderer's init.
	const capsets = [
		{ id: 2, version: 2, data: Uint8Array.of(0x02, 0, 0, 0, 0x86, 0x07, 0x37, 0xf0, 0x0a) },
		{ id: 1, version: 1, data: Uint8Array.of(0x01, 0, 0, 0, 0x86, 0x07, 0x37, 0xf0) },
	];
	const want: SavedGpu = { build: "5eab0f68f0a995fd", profile: 1, capset1: "01000000860737f0", capset2: "02000000860737f00a" };
	assert.deepEqual(savedGpuOf({ capsets, buildId: "5eab0f68f0a995fd" }), want);
	assert.deepEqual(parseSavedGpu(JSON.parse(JSON.stringify(want))), want, "read back as gpu.json is");
	assert.equal(savedGpuOf({ capsets: capsets.slice(0, 1), buildId: "5eab0f68f0a995fd" }), null, "no capset 1 or 2: none");
	assert.equal(savedGpuOf({ capsets, buildId: "" }), null, "a module without a build id: none");
	assert.equal(savedGpuOf({ capsets }), null);
});

test("phoneGpuFacts: a continued save's own facts, else the set's gpu.json after a restore, else the renderer's after a fresh boot", async () => {
	const saved: SavedGpu = { build: "a", profile: 1, capset1: "01", capset2: "02" };
	const fromSet: SavedGpu = { ...saved, build: "set" }, fromBoot: SavedGpu = { ...saved, build: "boot" };
	const asked: string[] = [];
	const set = async () => (asked.push("set"), fromSet), boot = async () => (asked.push("boot"), fromBoot);
	assert.equal(await phoneGpuFacts({ continued: saved, restored: true, set, boot }), saved);
	assert.deepEqual(asked, [], "a continue reads nothing");
	assert.equal(await phoneGpuFacts({ continued: null, restored: true, set, boot }), fromSet);
	assert.equal(await phoneGpuFacts({ continued: null, restored: false, set, boot }), fromBoot);
	assert.deepEqual(asked, ["set", "boot"]);
	assert.equal(await phoneGpuFacts({ continued: null, restored: false, set, boot: async () => null }), null);
});

/** Deterministic 32-bit words (xorshift32). */
function words(seed: number): () => number {
	let x = seed;
	return () => (x ^= x << 13, x ^= x >>> 17, x ^= x << 5, x >>> 0);
}

const FINGERPRINT = "Linux version 6.12.0-kw (kw@build) (clang version 19.1.0) #6d76af28e3c0 SMP PREEMPT Tue Dec  9 10:00:00 UTC 2026";
const DISK = { name: "kwdisk:android-gpu1", identity: "kwdisk:android-gpu1 size=1048576 bs=4096 uid=00c0ffee", gen: 7, stamp: "s" };

/**
 * A 2 MiB machine parked in place (SnapshotOptions.inPlace): its memory shared, every fourth chunk zero, the others
 * random, and free pages that hold garbage (chunk 5 all free, chunk 6 half free); and that memory as a restore would
 * have it (the free pages zero).
 */
function parked(seed = 3): { snap: KernelSnapshot; want: Uint8Array } {
	const memory = newSnapshotMemory(2 << 20, true), next = words(seed);
	const w = new Uint32Array(memory.buffer, memory.byteOffset, memory.length / 4);
	for (let i = 0; i < w.length; i++) if (Math.floor((i * 4) / CHUNK) % 4) w[i] = next() | 1;
	const freePages = new Uint8Array(memory.length / PAGE / 8);
	freePages[10] = freePages[11] = 0xff; // chunk 5
	freePages[12] = 0xff; // chunk 6, pages 0-7
	const want = memory.slice();
	want.fill(0, 5 * CHUNK, 6 * CHUNK);
	want.fill(0, 6 * CHUNK, 6 * CHUNK + 8 * PAGE);
	const snap: KernelSnapshot = {
		version: 1, fingerprint: FINGERPRINT, cpus: 4, memory64: false, memory, freeBytes: 24 * PAGE, freePages, monotonicMs: 1234.5,
		consoleSize: 0, input: new Uint8Array(0), disks: [DISK], devices: { display: null, network: { mac: [2, 0, 0, 0, 0, 1] } }, gpu: Uint8Array.of(9, 8, 7, 6),
	};
	return { snap, want };
}

/** A machine as savePhone drives it: the guest's commands, the snapshot (commit, then the hold), the data disk's export. */
function machine(o: { snap?: KernelSnapshot; exportFails?: boolean; events?: string[] } = {}) {
	const snap = o.snap ?? parked().snap, events = o.events ?? [];
	const ran: { opts?: SnapshotOptions; decision?: string; execs: string[] } = { execs: [] };
	const vm = {
		gl: { gpu: { snapshots: true, stats: { commands: 1 }, scanout: { seq: 1 } } },
		async exec(file: string, args: string[]) {
			ran.execs.push([file, ...args].join(" "));
			if (file === "cmd") return { stdout: "Night mode: yes\n", stderr: "", exitCode: 0 };
			return { stdout: "Result: Parcel(NULL)\n", stderr: "", exitCode: 0 };
		},
		async exportDisk(index: number) {
			assert.equal(index, 0);
			if (o.exportFails) throw new Error("the data disk did not export");
			return { size: 1 << 20, blocks: 3, parts: [new Uint8Array(3 * 4096 + 64).fill(7)] };
		},
		async snapshot(opts: SnapshotOptions) {
			ran.opts = opts;
			const signal = new AbortController().signal;
			try {
				await opts.commit!(snap, signal);
			} catch (e) {
				events.push("commit failed");
				throw new Error(`snapshot: the commit failed: ${(e as Error).message}`, { cause: e });
			}
			ran.decision = await opts.hold!(snap, signal);
			events.push(`hold: ${ran.decision}`);
			return snap;
		},
	};
	return { vm: vm as unknown as WorkerKernel, ran, snap };
}

/** A pool worker that runs save-pool-worker.ts's handler in this thread, through structured clones. */
class FakeWorker {
	onmessage: ((e: { data: PieceReply }) => void) | null = null;
	onerror: ((e: unknown) => void) | null = null;
	onmessageerror: ((e: unknown) => void) | null = null;
	terminated = false;
	postMessage(msg: PieceJob): void {
		void handlePiece(structuredClone(msg)).then((r) => {
			if (!this.terminated) this.onmessage?.({ data: structuredClone(r, { transfer: replyTransfer(r) }) });
		});
	}
	terminate(): void {
		this.terminated = true;
	}
}
const spawn = () => new FakeWorker() as unknown as Worker;

const GPU: AndroidGpuFacts = { renderer: "ANGLE (Apple, Metal)", guestGles: "GLES: Mesa, virgl (WebGL2), OpenGL ES 3.0", profile: 1 };
const SAVED_GPU = { build: "5eab0f68f0a995fd", profile: 1, capset1: "00ff", capset2: "ff00" };
const LOOK: LookSeen = { look: "dark", applied: true };

/** savePhone's context for phone `phoneId`; `stages` collects its status stages, `events` when the phone went on. */
function context(o: { phoneId?: string; previousBytes?: number; events?: string[]; stages?: string[] } = {}) {
	return {
		kernel: { file: "unkernel.wasm", size: 5, sha256: "f".repeat(64) },
		distro: { file: "android.erofs", size: 6, sha256: "a".repeat(64) },
		gl: { virgl: { file: "virgl.wasm", size: 7, sha256: "1".repeat(64) }, glue: { file: "virgl.mjs", sha256: "2".repeat(64) } },
		screen: { width: 1080, height: 2400, dpi: 420 }, homeMs: 55000, look: () => LOOK,
		stage: (w: string) => void o.stages?.push(w),
		release: "v7", phoneId: o.phoneId ?? "phone-1", gpuSaved: SAVED_GPU,
		...(o.previousBytes === undefined ? {} : { previousBytes: o.previousBytes }),
		goesOn: () => void o.events?.push("goes on"),
	};
}

const QUIET = { idleMs: 0, waitMs: 2000, wakeMs: 2000 };
const roomy = async () => ({ quota: 1e12, usage: 0 });
/** The test seams: the fake OPFS, its room, the pool's in-process workers in pieces of 8 chunks. */
const seams = (root: FileSystemDirectoryHandle, estimate = roomy) => ({ root, estimate, spawn, cores: 4, quiet: QUIET, pieceChunks: 8 });

const fileOf = (tree: Map<string, any>, slot: string, name: string): Uint8Array => tree.get("wasmdroid-saved").get(slot).get(name);
const slotFiles = (tree: Map<string, any>, slot: string): Map<string, Uint8Array> => tree.get("wasmdroid-saved").get(slot);

test("savePhone saves the paused memory in pieces into the browser, and the phone goes on", async () => {
	const { root, tree } = fakeOpfs();
	const events: string[] = [], stages: string[] = [];
	const { snap, want } = parked();
	const { vm, ran } = machine({ snap, events });
	const m = await savePhone(vm, GPU, context({ events, stages }), {}, seams(root));
	// The snapshot in place, with the data disk exported at its point, and the phone goes on once the pieces are made.
	assert.equal(ran.opts?.inPlace, true);
	assert.equal(ran.opts?.dropCaches, true);
	assert.equal(typeof ran.opts?.commit, "function");
	assert.equal(ran.decision, "continue");
	assert.deepEqual(events, ["hold: continue", "goes on"]);
	assert.deepEqual(ran.execs, ["cmd uimode night", "sh -c service call SurfaceFlinger 1004"], "the look read, then the wake after the pause");
	// The manifest: its own checks, the facts given, and the browser's saved phone.
	assert.deepEqual(checkSaveManifest(structuredClone(m)), m);
	assert.equal(m.format, "unkernel-android-snapshot 2");
	assert.equal(m.release, "v7");
	assert.equal(m.phoneId, "phone-1");
	assert.deepEqual(m.build, { kernel: "6d76af28e3c0", image: "a".repeat(64), virgl: "1".repeat(64), glue: "2".repeat(64) });
	assert.deepEqual(m.gpuSaved, SAVED_GPU);
	assert.equal(m.scheme, "dark");
	assert.equal(m.cpus, 4);
	assert.equal(m.memoryMiB, 2);
	assert.deepEqual(m.display, { width: 1080, height: 2400, dpi: 420 });
	assert.ok(!Number.isNaN(Date.parse(m.made)));
	assert.equal(m.head.file, "head.kwsnap.gz");
	assert.deepEqual(m.pieces.map((p) => [p.file, p.first, p.end]), [["piece-000.gz", 0, 8], ["piece-001.gz", 8, 16], ["piece-002.gz", 16, 24], ["piece-003.gz", 24, 32]]);
	assert.deepEqual({ ...m.data, size: 0, sha256: "" }, { file: "data.kwsparse.gz", size: 0, sha256: "", name: "android", version: "gpu1", uid: "00c0ffee", gen: 7, diskSize: 1048576, blocks: 3 });
	assert.equal(m.gpu.renderer, GPU.renderer);
	assert.equal(m.bytes, m.head.size + m.pieces.reduce((n, p) => n + p.size, 0) + m.data.size);
	const saved = await readSaved(root);
	assert.deepEqual(saved?.manifest, m);
	// The files are what the manifest says, and they give the machine back: the head, then each piece on its own.
	const slot = saved!.slot;
	for (const f of [m.head, ...m.pieces, m.data]) {
		assert.equal(fileOf(tree, slot, f.file).length, f.size, f.file);
		assert.equal(sha256(fileOf(tree, slot, f.file)), f.sha256, f.file);
	}
	const head = decodeHead(gunzipSync(fileOf(tree, slot, m.head.file)));
	assert.equal(head.memoryBytes, 2 << 20);
	assert.equal(head.pieces, 4);
	assert.equal(head.snapshot.fingerprint, FINGERPRINT);
	assert.deepEqual([...head.snapshot.gpu!], [9, 8, 7, 6]);
	const back = new Uint8Array(2 << 20);
	for (const p of m.pieces) {
		const raw = gunzipSync(fileOf(tree, slot, p.file));
		assert.equal(raw.length, p.rawSize, p.file);
		decodePieceInto(back, raw, { first: p.first, end: p.end });
	}
	assert.ok(Buffer.from(back).equals(Buffer.from(want)), "the pieces give the memory back, its free pages zero");
	assert.equal(gunzipSync(fileOf(tree, slot, m.data.file)).length, 3 * 4096 + 64);
	assert.ok(stages.some((s) => /^compressing the memory: piece 4 of 4 /.test(s)), stages.join("\n"));
});

test("savePhone refuses with the room line before anything is written, and the phone goes on", async () => {
	for (const [previousBytes, need] of [[undefined, Math.ceil(Math.ceil(((2 << 20) - 24 * PAGE) / 3) * 1.1)], [5e9, Math.ceil(5e9 * 1.1)]] as const) {
		const { root, tree } = fakeOpfs();
		const events: string[] = [];
		const { vm, ran } = machine({ events });
		const err = await savePhone(vm, GPU, context({ events, ...(previousBytes === undefined ? {} : { previousBytes }) }), {}, seams(root, async () => ({ quota: 1000, usage: 400 })))
			.then(() => assert.fail("saved"), (e: unknown) => e);
		assert.ok(err instanceof NoRoom, String(err));
		assert.equal(err.free, 600);
		assert.equal(err.need, need);
		assert.equal(err.message, roomLine(600, need));
		assert.equal(tree.has("wasmdroid-saved"), false, "nothing written");
		assert.equal(ran.decision, "continue");
		assert.deepEqual(events, ["hold: continue", "goes on"]);
		assert.equal(ran.execs.at(-1), "sh -c service call SurfaceFlinger 1004", "woken");
	}
});

test("a failed save leaves the previous save whole, and the phone goes on", async () => {
	const { root, tree } = fakeOpfs();
	const first = await savePhone(machine().vm, GPU, context(), {}, seams(root));
	// The pool cannot start: the slot it began is emptied.
	const events: string[] = [];
	const { vm, ran } = machine({ snap: parked(9).snap, events });
	const failing = { ...seams(root), spawn: (): Worker => { throw new Error("no workers here"); } };
	await assert.rejects(savePhone(vm, GPU, context({ events }), {}, failing), /no workers here/);
	assert.equal(ran.decision, "continue");
	assert.deepEqual(events, ["hold: continue", "goes on"]);
	const saved = await readSaved(root);
	assert.deepEqual(saved?.manifest, first);
	const other = saved!.slot === "a" ? "b" : "a";
	assert.deepEqual([...(tree as Map<string, any>).get("wasmdroid-saved").get(other).keys()], [], "the other slot is empty");
	// A data disk that does not export: the snapshot gives up before the hold, nothing is written, the phone goes on.
	const e2: string[] = [];
	const m2 = machine({ exportFails: true, events: e2 });
	await assert.rejects(savePhone(m2.vm, GPU, context({ events: e2 }), {}, seams(root)), /the data disk did not export/);
	assert.deepEqual(e2, ["commit failed", "goes on"]);
	assert.deepEqual((await readSaved(root))?.manifest, first);
});

test("savePhone refuses a look not in place before the pause", async () => {
	const { root } = fakeOpfs();
	const { vm, ran } = machine();
	const ctx = { ...context(), look: () => ({ look: "light", applied: true }) as LookSeen };
	await assert.rejects(savePhone(vm, GPU, ctx, {}, seams(root)), /^Error: Android's night mode is yes, but the image's look service reported the light look in place/);
	assert.equal(ran.opts, undefined, "no snapshot");
});

test("cores note", () => {
	assert.equal(coresNote(8, 4), "This phone was saved with 8 CPUs. This computer has 4 cores, so it runs slower.");
	assert.equal(coresNote(4, 8), null);
	assert.equal(coresNote(4, 4), null);
	assert.equal(coresNote(4, undefined), null);
});

/** continuePhone's context on a page with a network: the GPU check's answer (`gpu`), and what it seeded and started. */
function continuing(gpu: GpuCheck | null = null) {
	const got: { seeded?: { bytes: Uint8Array; data: SaveManifest["data"] }; snap?: KernelSnapshot; stages: string[] } = { stages: [] };
	const ctx = {
		net: true,
		gpu: async () => gpu,
		seed: async (bytes: Uint8Array, data: SaveManifest["data"]) => void (got.seeded = { bytes, data }),
		start: async (snap: KernelSnapshot) => ((got.snap = snap), "vm"),
		stage: (w: string) => void got.stages.push(w),
	};
	return { ctx, got };
}

test("continuePhone gives the saved machine back from the browser's pieces", async () => {
	const { root } = fakeOpfs();
	const { snap, want } = parked();
	const m = await savePhone(machine({ snap }).vm, GPU, context(), {}, seams(root));
	const saved = (await readSaved(root))!;
	const { ctx, got } = continuing({ renderer: "ANGLE (Apple, Metal)", build: "5eab0f68f0a995fd", covers: { 1: true, 2: true } });
	assert.equal(await continuePhone(saved, ctx, { root, spawn, cores: 4 }), "vm");
	const back = got.snap!;
	assert.ok(back.memory.buffer instanceof SharedArrayBuffer, "a shared memory, which the kernel worker takes by reference");
	assert.ok(Buffer.from(back.memory).equals(Buffer.from(want)), "the memory as saved, its free pages zero");
	assert.equal(back.fingerprint, FINGERPRINT);
	assert.equal(back.cpus, 4);
	assert.deepEqual(back.disks, [DISK]);
	assert.deepEqual([...back.gpu!], [9, 8, 7, 6]);
	assert.equal(back.freePages, undefined);
	assert.deepEqual(got.seeded!.data, m.data, "the data disk seeded with the save's uid, generation and size");
	assert.equal(sha256(got.seeded!.bytes), m.data.sha256);
	assert.ok(got.stages.some((x) => /^unpacking its memory: piece 4 of 4 on 3 workers/.test(x)), got.stages.join("\n"));
});

test("continuePhone refuses before anything runs: a GPU that cannot run the save, another network, a damaged piece; the save stays", async () => {
	const { root, tree } = fakeOpfs();
	await savePhone(machine().vm, GPU, context(), {}, seams(root));
	const saved = (await readSaved(root))!;
	let allocated = 0;
	const memory = (n: number) => (allocated++, newSnapshotMemory(n, true));
	const gpu = continuing({ renderer: "SwiftShader", build: "b", covers: { 1: false, 2: true }, diffs: ["capset 1: max_texture_size 8192 < 16384"] });
	const e = await continuePhone(saved, gpu.ctx, { root, spawn, cores: 4, memory }).then(() => assert.fail("continued"), (x: unknown) => x);
	assert.ok(e instanceof NotRestored && e.kind === "mismatch", String(e));
	assert.equal(e.message, "this device's GPU cannot run the saved phone: capset 1: max_texture_size 8192 < 16384 (SwiftShader)");
	assert.equal(allocated, 0, "refused before the memory");
	assert.equal(gpu.got.seeded, undefined);
	// A page without a network: the snapshot has a network device, refused from its head, before the memory.
	const offline = continuing();
	await assert.rejects(continuePhone(saved, { ...offline.ctx, net: false }, { root, spawn, cores: 4, memory }), (x: unknown) => x instanceof NotRestored && x.kind === "mismatch");
	assert.equal(allocated, 0);
	// A piece whose bytes changed in the browser's storage: refused by its SHA-256; nothing starts.
	const piece = fileOf(tree, saved.slot, saved.manifest.pieces[1]!.file);
	piece[piece.length - 1]! ^= 1;
	const bad = continuing();
	await assert.rejects(continuePhone(saved, bad.ctx, { root, spawn, cores: 4 }), /piece 1 \(chunks 8-16\) has sha256/);
	assert.equal(bad.got.snap, undefined);
	assert.deepEqual((await readSaved(root))?.manifest, saved.manifest, "the save stays");
});

test("continue keeps the save when memory fails", async () => {
	// Review Focus 5: a computer that cannot allocate the phone's memory gets today's allocation message.
	assert.equal(notRestored(new RangeError("Array buffer allocation failed")).kind, "allocation");
	const { root, tree } = fakeOpfs();
	await savePhone(machine().vm, GPU, context(), {}, seams(root));
	const saved = (await readSaved(root))!;
	const hashes = () => new Map([...slotFiles(tree, saved.slot)].map(([k, v]) => [k, sha256(v)]));
	const files = hashes();
	// The continue as the page runs it (tried twice, as a set's restore), on the injected browser storage.
	const { ctx, got } = continuing();
	let allocations = 0;
	const failing = { root, spawn, cores: 4, memory: (): Uint8Array => { allocations++; throw new RangeError("Array buffer allocation failed"); } };
	const r = await restoreTwice(() => continuePhone(saved, ctx, failing), { started: () => 0, pauseMs: 500, again: (why) => why.message, wait: async () => {} });
	assert.equal(r.tries, 2, "an allocation is tried once more");
	assert.equal(allocations, 2);
	assert.ok("why" in r && r.why.kind === "allocation", JSON.stringify(r));
	assert.equal(r.why.message, "this browser could not allocate the machine's memory (Array buffer allocation failed)");
	assert.equal(got.snap, undefined, "nothing started");
	// The save is kept: the same manifest, every file as it was (no removal, no write).
	assert.deepEqual((await readSaved(root))?.manifest, saved.manifest);
	assert.deepEqual(hashes(), files);
});

test("savePhone into Blobs (the room line's copy): no room asked, nothing in the browser's saved phone, one file that reads back", async () => {
	const { root, tree } = fakeOpfs();
	const events: string[] = [];
	const { snap, want } = parked();
	const copy = blobSave();
	// The browser has no room, and the copy does not ask it.
	const m = await savePhone(machine({ snap, events }).vm, GPU, { ...context({ events }), into: async () => copy }, {}, seams(root, async () => ({ quota: 1000, usage: 999 })));
	assert.equal(tree.has("wasmdroid-saved"), false, "nothing written to the browser's saved phone");
	assert.deepEqual(events, ["hold: continue", "goes on"]);
	assert.deepEqual(checkSaveManifest(structuredClone(m)), m);
	const r = await readFile(await copy.file());
	assert.deepEqual(r.manifest, m);
	for (const f of [m.head, ...m.pieces, m.data]) assert.equal(sha256(new Uint8Array(await r.part(f.file).arrayBuffer())), f.sha256, f.file);
	const back = new Uint8Array(2 << 20);
	for (const p of m.pieces) decodePieceInto(back, gunzipSync(new Uint8Array(await r.part(p.file).arrayBuffer())), { first: p.first, end: p.end });
	assert.ok(Buffer.from(back).equals(Buffer.from(want)), "the pieces give the memory back");
	// A failed save into Blobs gives no file.
	const failed = blobSave();
	await assert.rejects(savePhone(machine({ exportFails: true }).vm, GPU, { ...context(), into: async () => failed }, {}, seams(root)), /did not export/);
	await assert.rejects(failed.file(), /no save/);
});

test("a downloaded copy loads into another browser and continues there", async () => {
	const copy = blobSave();
	const { snap, want } = parked();
	const m = await savePhone(machine({ snap }).vm, GPU, { ...context(), into: async () => copy }, {}, seams(fakeOpfs().root));
	const other = fakeOpfs();
	const c = context();
	const served = {
		kernel: { url: "/_android/unkernel.wasm", ...c.kernel, buildId: "6d76af28e3c0" },
		distro: { url: "/distros/android.erofs", size: c.distro.size, sha256: c.distro.sha256, imageSha256: c.distro.sha256, imageId: null, front: null, pieces: [], remap: null, trace: false },
		gl: c.gl,
	};
	const saved = await loadFile(await copy.file(), { served, replace: async () => assert.fail("no save to replace") }, { root: other.root });
	assert.ok(saved !== "cancelled");
	assert.deepEqual(saved.manifest, m);
	const { ctx, got } = continuing({ renderer: "ANGLE (Apple, Metal)", build: "5eab0f68f0a995fd", covers: { 1: true, 2: true } });
	assert.equal(await continuePhone(saved, ctx, { root: other.root, spawn, cores: 4 }), "vm");
	assert.ok(Buffer.from(got.snap!.memory).equals(Buffer.from(want)), "the memory as saved");
	assert.equal(sha256(got.seeded!.bytes), m.data.sha256);
});
