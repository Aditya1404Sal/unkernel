// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the files portal's transfers (src/files-flow.ts) without a kernel or a DOM: a fake guest whose
// sendFile the test feeds (onBytes) and ends (lands or fails), Node's mock timers for setTimeout and Date (the flow's
// clock is Date.now here), and the page store's portal, HUD and Add files label recorded by a subscriber. They cover
// the in flow (the room check, the save-limit line, the move's steps and times, cancel, failure, refusals, reduced
// motion), the out flow (Get, Get as .zip, its Cancel), each transfer's row in the Transfers tab, the tree's reads
// (refresh, list), the HUD's tap and the HUD drawn (FilesHud.tsx, with React's server renderer); and that the portal
// has no idle state: it shows only while files move.
//
//   node --test web/test/files-flow.test.ts
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { KernelHandle } from "../../js/core/instance.ts";
import { saveRoomAfter } from "../src/android-apk.ts";
import { Cancelled, FILES_MARGIN, LIST_MAX, TooBigToRead, type FolderCount, type SendOptions, type SharedFile, type SharedList } from "../src/android-files.ts";
import { DATA_RAW_MAX } from "../src/android-manifest.ts";
import { transferLine } from "../src/android-transfers.ts";
import * as ui from "../src/android-ui.ts";
import { androidUi, uiDrop, uiFiles, uiHud, uiPortal, type HudUi, type PortalUi, type Toast } from "../src/android-ui.ts";
import { MOVE, SAVE_MAX, filesFlow, shortReason, type FilesGuest, type FilesOptions } from "../src/files-flow.ts";
import {
	FILES_EMPTY, FILES_INDEXING, FILES_KEEP, FILES_NOT_READY, FILES_RUN, FILES_SHORT, FILES_TABS, FOLDER_REFUSED, HUD_TAP, filesFailed, filesIdle, filesNoRoom, filesNotListed, filesUnread,
	saveFailed, saveRoomLost, tooBigText, zipCut, type FilesTab,
} from "../src/wasmdroid-text.ts";
import { zipDirectory, zipEntryStream } from "../src/zip-read.ts";
import { ZIP_MAX_ENTRIES } from "../src/zip-write.ts";
import { loadTsx } from "./load-tsx.ts";

const VM = {} as KernelHandle;
const MiB = 1048576;
const GiB = 1024 ** 3;
/** Lets the flow's promises run, Blob streams included (setImmediate is not mocked). */
const flush = async () => {
	for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};
const file = (name: string, size: number) => new File([new Uint8Array(size)], name);
const bytes = async (s: ReadableStream<Uint8Array> | Blob) => new Uint8Array(await new Response(s).arrayBuffer());

interface Send {
	file: File;
	o: SendOptions;
	/** The file landed under `name` (default its own). */
	land(name?: string): void;
	fail(e: unknown): void;
}

/** A guest the test drives: each sendFile waits for the test (feed, land, fail); an abort rejects it with Cancelled. */
function fakeGuest() {
	const sends: Send[] = [];
	const g = {
		free: 64 * GiB,
		sends,
		/** The names sendFile got, in order. */
		sent: [] as string[],
		frees: 0,
		reads: [] as string[],
		/** Each read's `max`. */
		maxes: [] as Array<number | undefined>,
		opened: 0,
		/** A read's answer: the Blob, or an error. */
		blobs: new Map<string, Blob | Error>(),
		/** Held reads and lists, answered by the test. */
		heldReads: false,
		readsWaiting: [] as Array<() => void>,
		lists: [] as Array<{ tab: FilesTab; max: number | undefined; answer(l: SharedList | Error): void }>,
		/** Held reads of the six folders, answered by the test. */
		folders: [] as Array<{ answer(f: readonly FolderCount[] | Error): void }>,
		openWaits: null as Promise<void> | null,
		/** An abort leaves a send running, as sendFile does once the last byte went: it lands or fails as the test says. */
		lateAbort: false,
		/** The machine's INDEX queue is not empty. */
		indexingNow: false,
		guest: {} as FilesGuest,
	};
	g.guest = {
		sendFile: (_v: KernelHandle, f: File, o: SendOptions) => new Promise<string>((resolve, reject) => {
			if (o.signal.aborted) return reject(new Cancelled("cancelled"));
			g.sent.push(f.name);
			o.signal.addEventListener("abort", () => {
				if (!g.lateAbort) reject(new Cancelled("cancelled"));
			}, { once: true });
			sends.push({ file: f, o, land: (name = f.name) => resolve(name), fail: reject });
		}),
		freeBytes: async () => {
			g.frees++;
			return g.free;
		},
		readShared: async (_v: KernelHandle, f: SharedFile, o?: { max?: number }) => {
			g.reads.push(f.path);
			g.maxes.push(o?.max);
			if (g.heldReads) await new Promise<void>((r) => g.readsWaiting.push(r));
			const b = g.blobs.get(f.path);
			if (b === undefined) throw new Error(`cat: ${f.path}: No such file or directory`);
			if (b instanceof Error) throw b;
			return b;
		},
		listShared: (_v: KernelHandle, tab: FilesTab, max?: number) => new Promise<SharedList>((resolve, reject) => {
			g.lists.push({ tab, max, answer: (l) => (l instanceof Error ? reject(l) : resolve(l)) });
		}),
		listFolders: () => new Promise<readonly FolderCount[]>((resolve, reject) => {
			g.folders.push({ answer: (f) => (f instanceof Error ? reject(f) : resolve(f)) });
		}),
		openDownloads: async () => {
			if (g.openWaits) await g.openWaits;
			g.opened++;
		},
		indexing: () => g.indexingNow,
	};
	return g;
}

const CLOSED: PortalUi = { kind: "closed" };

/** A flow on a fresh store, with mock timers from t = 0, its options recorded. */
function harness(t: TestContext, opt: { blocks?: number; reduced?: boolean; busy?: () => string | undefined; ready?: boolean } = {}) {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
	androidUi.set((s) => ({ portal: CLOSED, hud: null, bench: { ...s.bench, panel: null }, filesTab: "Download", filesList: null, filesFolders: null, filesTile: null, filesSaving: null, filesZip: null, transfers: [] }));
	const g = fakeGuest();
	const status: Record<string, string> = {};
	const lines: Array<[string, string | null]> = [];
	const toasts: Toast[] = [];
	const logs: string[] = [];
	const downloads: Array<{ blob: Blob; name: string }> = [];
	const released: string[] = [];
	const portals: PortalUi[] = [];
	const huds: Array<{ hud: HudUi | null; at: number }> = [];
	const tiles: Array<string | null> = [];
	let was = androidUi.get();
	const off = androidUi.subscribe(() => {
		const s = androidUi.get();
		if (was.portal !== s.portal) portals.push(s.portal);
		if (was.hud !== s.hud) huds.push({ hud: s.hud, at: Date.now() });
		if (was.filesTile !== s.filesTile) tiles.push(s.filesTile);
		was = s;
	});
	t.after(() => {
		off();
		androidUi.set((s) => ({ portal: CLOSED, hud: null, bench: { ...s.bench, panel: null }, filesTab: "Download", filesList: null, filesFolders: null, filesTile: null, filesSaving: null, filesZip: null, transfers: [] }));
	});
	const o: FilesOptions = {
		status: (k, v) => {
			lines.push([k, v]);
			if (v === null) delete status[k];
			else status[k] = v;
		},
		log: (m) => logs.push(m),
		toast: (x) => toasts.push(x),
		busy: () => opt.busy?.(),
		dataBlocks: () => opt.blocks,
		download: (blob, name) => {
			downloads.push({ blob, name });
			// Its release: the page revokes the download's Blob URL.
			return () => void released.push(name);
		},
		reduced: () => !!opt.reduced,
		guest: g.guest,
		now: () => Date.now(),
	};
	const f = filesFlow(o);
	if (opt.ready !== false) f.ready(VM);
	// One ms at a time: a mocked tick dates a timer set during it from the tick's end, not from when it was set.
	const tick = (ms: number) => {
		for (let i = 0; i < ms; i++) t.mock.timers.tick(1);
	};
	/** The in portal's steps, in order, without repeats. */
	const steps = () => portals.filter((p) => p.kind === "in" || p.kind === "out").map((p) => (p as { step: string }).step).filter((s, i, a) => i === 0 || a[i - 1] !== s);
	/** The HUD as it opened, without its step and id. */
	const opened = () => huds.filter((h) => h.hud?.step === "open").map((h) => ({ ...pick(h.hud!), at: h.at }));
	const fileLines = () => lines.filter(([k]) => k === "files").map(([, v]) => v);
	return { f, g, status, lines, toasts, logs, downloads, released, portals, huds, tiles, tick, steps, opened, fileLines };
}

/** The store's list, which must be an answer. */
function listed() {
	const l = androidUi.get().filesList;
	assert.ok(l?.state === "ok", JSON.stringify(l));
	return l;
}
const pick = (h: HudUi | null) => (h ? { title: h.title, line: h.line, tap: h.tap, tone: h.tone, where: h.where } : null);
/** Feeds a send all its bytes, then lands it. */
async function sendAll(s: Send, name?: string) {
	s.o.onBytes(s.file.size);
	s.land(name);
	await flush();
}

test("MOVE and SAVE_MAX: the move's times and the 1 GiB cap", () => {
	assert.deepEqual(MOVE, { openMs: 600, suckMs: 600, ringAfterMs: 1000, beamMs: 900, closeMs: 400, hudOpenMs: 350, hudMs: 4000, hudEndMs: 450, flyMs: 900, fadeMs: 200 });
	assert.equal(SAVE_MAX, 1073741824);
});

test("in: three files, one name taken: sent in order, steps suck → send → beam → close (bytes held past suckMs), the HUD '3 FILES → DOWNLOADS' with TAP TO OPEN", async (t) => {
	const h = harness(t);
	h.f.take([file("a.pdf", MiB), file("a.pdf", MiB), file("song.mp3", 2 * MiB)], 0, "drop");
	assert.deepEqual(androidUi.get().portal, { kind: "in", step: "suck", name: "a.pdf", size: MiB, i: 1, n: 3, got: 0, ring: false }, "the first file's card at once");
	assert.equal(h.f.transferring(), FILES_RUN);
	await flush();
	assert.equal(h.g.sends.length, 1);
	assert.match(h.g.sends[0]!.o.temp, /^\.wasmdroid-in\.[0-9a-f]{12}$/);
	h.g.sends[0]!.o.onBytes(MiB / 2);
	h.tick(MOVE.suckMs);
	assert.equal((androidUi.get().portal as { step: string }).step, "send", "bytes still go when the suck ends");
	await sendAll(h.g.sends[0]!);
	assert.deepEqual(androidUi.get().portal, { kind: "in", step: "send", name: "a.pdf", size: MiB, i: 2, n: 3, got: 0, ring: false }, "the next file's card");
	await sendAll(h.g.sends[1]!, "a (1).pdf");
	await sendAll(h.g.sends[2]!);
	assert.equal(h.g.sends[1]!.o.temp === h.g.sends[0]!.o.temp, false, "a temp name of its own for each file");
	assert.equal((androidUi.get().portal as { step: string }).step, "beam", "the beam at the last byte, the suck being over");
	h.tick(MOVE.beamMs);
	assert.deepEqual(h.steps(), ["suck", "send", "beam", "close"]);
	assert.deepEqual(h.g.sent, ["a.pdf", "a.pdf", "song.mp3"]);
	const run = h.f.runs[0]!;
	assert.deepEqual(run.landed, ["a.pdf", "a (1).pdf", "song.mp3"]);
	assert.deepEqual([run.dir, run.via, run.result, run.files, run.bytes], ["in", "drop", "done", ["a.pdf", "a.pdf", "song.mp3"], 4 * MiB]);
	assert.deepEqual(pick(androidUi.get().hud), { title: "◇ TRANSFER COMPLETE ◇", line: "3 FILES → DOWNLOADS", tap: true, tone: "ok", where: "phone" });
	assert.equal(androidUi.get().hud?.step, "open");
	assert.equal(h.status.files, "sent 3 files, 4.0 MiB in 0.6 s: a.pdf, a (1).pdf, song.mp3");
	assert.ok(h.fileLines().includes("sending 1 of 3: a.pdf, 0.0 of 1.0 MiB (0.0 s)"), h.fileLines().join("\n"));
	// The HUD: open, show for hudMs, end for hudEndMs, then gone; the portal closes after closeMs.
	h.tick(MOVE.hudOpenMs);
	assert.equal(androidUi.get().hud?.step, "show");
	h.tick(MOVE.closeMs - MOVE.hudOpenMs);
	assert.equal(androidUi.get().portal.kind, "closed", "closeMs after the close started");
	assert.equal(h.f.transferring(), undefined);
	h.tick(MOVE.hudMs - (MOVE.closeMs - MOVE.hudOpenMs));
	assert.equal(androidUi.get().hud?.step, "end");
	h.tick(MOVE.hudEndMs);
	assert.equal(androidUi.get().hud, null);
});

test("in: the portal closes closeMs after its close starts, and only then may the next transfer start", async (t) => {
	const h = harness(t);
	h.f.take([file("a.txt", 10)], 0, "pick");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs);
	assert.equal((androidUi.get().portal as { step: string }).step, "close");
	h.f.take([file("b.txt", 10)], 0, "pick");
	assert.equal(h.status.files, `refused: ${FILES_RUN}`, "the portal still moves");
	h.tick(MOVE.closeMs - 1);
	assert.equal(androidUi.get().portal.kind, "in");
	h.tick(1);
	assert.deepEqual(androidUi.get().portal, CLOSED);
	assert.equal(h.f.transferring(), undefined);
	h.f.take([file("c.txt", 10)], 0, "pick");
	assert.equal(androidUi.get().portal.kind, "in");
});

test("in: the HUD opens at most 1500 ms after the last byte, also when the last byte comes before the suck ends; it opens as the portal's close starts", async (t) => {
	const h = harness(t);
	// The last byte at 100 ms, inside the suck: no send step, the beam at suckMs, the HUD at suckMs + beamMs.
	h.f.take([file("tiny.txt", 100)], 0, "drop");
	await flush();
	h.tick(100);
	await sendAll(h.g.sends[0]!);
	assert.equal((androidUi.get().portal as { step: string }).step, "suck");
	h.tick(MOVE.suckMs - 100);
	assert.equal((androidUi.get().portal as { step: string }).step, "beam");
	h.tick(MOVE.beamMs - 1);
	assert.equal(androidUi.get().hud, null);
	h.tick(1);
	let run = h.f.runs[0]!;
	assert.deepEqual(h.steps(), ["suck", "beam", "close"]);
	assert.equal(h.opened().length, 1);
	assert.equal(h.opened()[0]!.at, 1500);
	assert.equal(run.lastByte, 100);
	assert.equal(run.hudAt, 1500);
	assert.ok(run.hudAt! - run.lastByte! <= 1500);
	assert.equal((androidUi.get().portal as { step: string }).step, "close", "the HUD opens as the close starts");
	h.tick(MOVE.closeMs + MOVE.hudOpenMs + MOVE.hudMs + MOVE.hudEndMs);

	// The last byte at 3000 ms: the beam at once, the HUD beamMs later.
	h.f.take([file("big.bin", 4 * MiB)], 0, "drop");
	await flush();
	const s = h.g.sends[1]!;
	s.o.onBytes(MiB);
	h.tick(3000);
	const start = h.f.runs[1]!.at;
	await sendAll(s);
	h.tick(MOVE.beamMs);
	run = h.f.runs[1]!;
	assert.equal(run.lastByte! - start, 3000);
	assert.equal(run.hudAt! - run.lastByte!, MOVE.beamMs);
	h.tick(MOVE.closeMs + MOVE.hudOpenMs + MOVE.hudMs + MOVE.hudEndMs);

	// The file lands after the beam ended (the guest's rename was slow): the HUD waits for it, so COMPLETE is true.
	h.f.take([file("slow.bin", MiB)], 0, "drop");
	await flush();
	const w = h.g.sends[2]!;
	h.tick(1000);
	w.o.onBytes(MiB);
	h.tick(MOVE.beamMs + 300);
	assert.equal(h.opened().length, 2, "no COMPLETE before the file landed");
	assert.equal((androidUi.get().portal as { step: string }).step, "beam");
	w.land();
	await flush();
	run = h.f.runs[2]!;
	assert.equal(run.hudAt! - run.lastByte!, MOVE.beamMs + 300);
	assert.equal(h.opened().length, 3);
});

test("in: too little room refuses every file before any byte: no sendFile, the HUD FAILED 'NOT ENOUGH ROOM IN THE PHONE', refused: filesNoRoom(room, total)", async (t) => {
	const h = harness(t);
	h.g.free = FILES_MARGIN + MiB;
	h.f.take([file("a.bin", MiB), file("b.bin", MiB)], 0, "target");
	assert.equal(androidUi.get().portal.kind, "in", "the portal moves at once");
	await flush();
	assert.deepEqual(h.g.sends, []);
	assert.equal(h.status.files, `refused: ${filesNoRoom(MiB, 2 * MiB)}`);
	assert.equal(h.status.files, "refused: The phone has room for 1.0 MB. These files need 2.1 MB.");
	assert.deepEqual(h.opened().map(({ at: _, ...x }) => x), [{ title: "◇ TRANSFER FAILED ◇", line: "NOT ENOUGH ROOM IN THE PHONE", tap: false, tone: "warn", where: "phone" }]);
	assert.deepEqual(h.steps(), ["suck", "close"], "no beam");
	assert.equal(h.f.runs[0]!.result, "refused");
	h.tick(MOVE.closeMs);
	assert.deepEqual(androidUi.get().portal, CLOSED);
	assert.equal(androidUi.get().filesTile, null);
	// Free under the margin is no room at all, never a negative size.
	h.g.free = FILES_MARGIN - 5 * MiB;
	h.f.take([file("c.bin", 10)], 0, "pick");
	await flush();
	assert.equal(h.status.files, `refused: ${filesNoRoom(0, 10)}`);
	assert.equal(h.status.files, "refused: The phone has room for 0 B. These files need 10 B.");
	assert.deepEqual(h.toasts, [], "no FILES_KEEP: nothing landed");
});

test("in: past DATA_RAW_MAX the files go ahead; 'files room' is set before the first byte with no Remove sentence; a refusal before the first byte removes it", async (t) => {
	const blocks = 261_000;
	assert.ok(saveRoomAfter(blocks, 0) <= DATA_RAW_MAX && saveRoomAfter(blocks, 4 * MiB) > DATA_RAW_MAX);
	const h = harness(t, { blocks });
	// One file that the phone refuses before its first byte: the line comes, then goes.
	h.f.take([file("one.bin", 4 * MiB)], 0, "drop");
	await flush();
	const one = saveRoomLost(saveRoomAfter(blocks, 4 * MiB), DATA_RAW_MAX, false, "this file");
	assert.equal(h.status["files room"], one);
	assert.ok(!one.includes("Remove"), one);
	assert.ok(one.startsWith("After this file, this phone can no longer be saved"), one);
	h.g.sends[0]!.fail(new Error("sh: can't create .wasmdroid-in.x: Permission denied"));
	await flush();
	assert.equal(h.status["files room"], undefined, "removed: no byte went in");
	assert.deepEqual(h.lines.filter(([k]) => k === "files room").map(([, v]) => v), [one, null]);
	h.tick(MOVE.closeMs);
	// Two files that go in: the line is set before the first byte and stays.
	h.f.take([file("a.bin", 2 * MiB), file("b.bin", 2 * MiB)], 0, "drop");
	await flush();
	const two = saveRoomLost(saveRoomAfter(blocks, 4 * MiB), DATA_RAW_MAX, false, "these files");
	assert.equal(h.status["files room"], two, "set before the first byte");
	assert.ok(two.startsWith("After these files, this phone can no longer be saved"), two);
	await sendAll(h.g.sends[1]!);
	await sendAll(h.g.sends[2]!);
	assert.equal(h.f.runs[1]!.result, "done");
	assert.equal(h.status["files room"], two, "kept");
});

test("in: cancel mid-file: that file aborted, the ones before it stay, no beam, the HUD '1 OF 3 FILES IN DOWNLOADS'", async (t) => {
	const h = harness(t);
	h.f.take([file("a.pdf", MiB), file("b.pdf", MiB), file("c.pdf", MiB)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.tick(700);
	h.g.sends[1]!.o.onBytes(MiB / 4);
	h.f.cancel();
	await flush();
	assert.equal(h.g.sends[1]!.o.signal.aborted, true, "the running sendFile was aborted");
	assert.equal(h.g.sends.length, 2, "the third was never sent");
	const run = h.f.runs[0]!;
	assert.deepEqual([run.result, run.landed], ["cancelled", ["a.pdf"]]);
	assert.equal(h.status.files, "cancelled after 1 of 3 files (0.7 s)");
	assert.deepEqual(h.steps(), ["suck", "send", "close"], "no beam");
	assert.deepEqual(h.opened().map(({ at: _, ...x }) => x), [{ title: "◇ TRANSFER CANCELLED ◇", line: "1 OF 3 FILES IN DOWNLOADS", tap: false, tone: "ok", where: "phone" }]);
	assert.deepEqual(h.toasts.map((x) => x.msg), [FILES_KEEP], "a transfer that landed a file");
	h.tick(MOVE.closeMs);
	assert.deepEqual(androidUi.get().portal, CLOSED);
	h.f.cancel();
	assert.equal(h.f.transferring(), undefined, "a cancel with nothing running does nothing");
});

test("in: a cancel after a file's last byte lets that file land: counted in CANCELLED, or COMPLETE when it was the last", async (t) => {
	const h = harness(t);
	h.g.lateAbort = true;
	h.f.take([file("a.pdf", MiB), file("b.pdf", MiB)], 0, "drop");
	await flush();
	h.g.sends[0]!.o.onBytes(MiB);
	h.f.cancel();
	h.g.sends[0]!.land();
	await flush();
	assert.equal(h.g.sends.length, 1, "the next file never started");
	assert.deepEqual([h.f.runs[0]!.result, h.f.runs[0]!.landed], ["cancelled", ["a.pdf"]]);
	assert.equal(pick(androidUi.get().hud)?.line, "1 OF 2 FILES IN DOWNLOADS");
	h.tick(MOVE.closeMs + MOVE.hudOpenMs + MOVE.hudMs + MOVE.hudEndMs);
	h.f.take([file("c.pdf", MiB)], 0, "drop");
	await flush();
	h.g.sends[1]!.o.onBytes(MiB);
	h.f.cancel();
	h.g.sends[1]!.land();
	await flush();
	h.tick(MOVE.suckMs + MOVE.beamMs);
	assert.deepEqual([h.f.runs[1]!.result, h.f.runs[1]!.landed], ["done", ["c.pdf"]]);
	assert.equal(pick(androidUi.get().hud)?.title, "◇ TRANSFER COMPLETE ◇");
});

test("in: a save of the phone is held while Android lists the landed files (indexing()), after the transfer itself ended", async (t) => {
	const h = harness(t);
	assert.equal(h.f.indexing(), undefined);
	h.f.take([file("a.pdf", MiB)], 0, "drop");
	await flush();
	h.g.indexingNow = true;
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	assert.equal(h.f.transferring(), undefined, "the portal has closed");
	assert.equal(h.f.indexing(), FILES_INDEXING);
	h.g.indexingNow = false;
	assert.equal(h.f.indexing(), undefined);
	t.mock.timers.reset();
	const early = harness(t, { ready: false });
	early.g.indexingNow = true;
	assert.equal(early.f.indexing(), undefined, "no machine, nothing to list");
});

test("in: files Android did not list after its second try get the status line 'files index', one line for the files one scan told", async (t) => {
	const h = harness(t);
	h.f.take([file("a.pdf", 10), file("b.pdf", 10)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[0]!);
	await sendAll(h.g.sends[1]!, "b (1).pdf");
	const D = "/storage/emulated/0/Download";
	h.g.sends[0]!.o.onIndexed?.(null, `${D}/a.pdf`);
	await flush();
	assert.equal(h.status["files index"], undefined);
	const why = `MediaStore did not index ${D}: no zygote64 under init`;
	h.g.sends[0]!.o.onIndexed?.(why, `${D}/a.pdf`);
	h.g.sends[1]!.o.onIndexed?.(why, `${D}/b (1).pdf`);
	await flush();
	assert.equal(h.status["files index"], filesNotListed(["a.pdf", "b (1).pdf"]));
	assert.equal(h.lines.filter(([k]) => k === "files index").length, 1);
	assert.deepEqual(h.logs.filter((l) => l.includes("did not index")), [`[files] ${why}`]);
	assert.equal(filesNotListed(["a.pdf"]), "Android has not listed a.pdf yet: it is in the phone's Download folder, but its Files app may not show it.");
	assert.equal(filesNotListed(["a.pdf", "b.pdf"]), "Android has not listed 2 of the files you added yet: they are in the phone's Download folder, but its Files app may not show them.");
});

test("android.ts holds Save my phone, Share and Save snapshot while a transfer runs or Android lists new files", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const blockers = src.split("saveBlocker({").slice(1).map((x) => x.slice(0, x.indexOf("})")));
	assert.equal(blockers.length, 2);
	for (const b of blockers) assert.ok(b.includes("transfer: files.transferring() ?? files.indexing()"), b);
});

test("in: the phone fills up on file 2: no beam, the HUD FAILED 'NOT ENOUGH ROOM IN THE PHONE', failed: '1 of 3 files went into Download, then …No space left on device'", async (t) => {
	const h = harness(t);
	h.f.take([file("a.pdf", MiB), file("b.pdf", MiB), file("c.pdf", MiB)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.g.sends[1]!.o.onBytes(MiB / 2);
	h.g.sends[1]!.fail(new Error("cat: xwrite: No space left on device"));
	await flush();
	assert.equal(h.g.sends.length, 2);
	assert.equal(h.status.files, `failed: ${filesFailed("cat: xwrite: No space left on device", 1, 3)}`);
	assert.equal(h.status.files, "failed: 1 of 3 files went into Download, then the transfer stopped: cat: xwrite: No space left on device");
	assert.deepEqual(h.opened().map(({ at: _, ...x }) => x), [{ title: "◇ TRANSFER FAILED ◇", line: "NOT ENOUGH ROOM IN THE PHONE", tap: false, tone: "warn", where: "phone" }]);
	assert.ok(!h.steps().includes("beam"));
	assert.deepEqual([h.f.runs[0]!.result, h.f.runs[0]!.landed], ["failed", ["a.pdf"]]);
	assert.deepEqual(h.toasts, [], "a failure's own line is the news, not FILES_KEEP");
});

test("in: a second take while one runs, a take while busy() or before ready: refused with no guest call", async (t) => {
	const early = harness(t, { ready: false });
	early.f.take([file("a.txt", 1)], 0, "drop");
	assert.equal(early.status.files, `refused: ${FILES_NOT_READY}`);
	early.f.never("this browser has no WebAssembly JSPI");
	early.f.take([file("a.txt", 1)], 0, "drop");
	assert.equal(early.status.files, "refused: this browser has no WebAssembly JSPI");
	await flush();
	assert.deepEqual([early.g.sends.length, early.g.frees], [0, 0]);
	assert.deepEqual(early.portals, [], "no move");
	assert.deepEqual(early.f.runs.map((r) => r.result), ["refused", "refused"]);
	t.mock.timers.reset();

	let busy: string | undefined = "a save of your phone runs; try again when it is done";
	const h = harness(t, { busy: () => busy });
	h.f.take([file("a.txt", 1)], 0, "drop");
	assert.equal(h.status.files, `refused: ${busy}`);
	await flush();
	assert.deepEqual([h.g.sends.length, h.g.frees, h.portals.length], [0, 0, 0]);
	busy = undefined;
	h.f.take([file("a.txt", MiB)], 0, "drop");
	await flush();
	assert.equal(h.g.sends.length, 1);
	const frees = h.g.frees;
	h.f.take([file("b.txt", 1)], 0, "target");
	assert.equal(h.status.files, `refused: ${FILES_RUN}`);
	await flush();
	assert.deepEqual([h.g.sends.length, h.g.frees], [1, frees], "no guest call for the second");
	assert.equal((androidUi.get().portal as { name: string }).name, "a.txt", "the first one's card stays");
	assert.deepEqual(h.f.runs.map((r) => r.result), ["refused", "running", "refused"]);
});

test("transferring() covers both directions: a Save while files go in, and files while a Save reads, are refused", async (t) => {
	const h = harness(t);
	const f: SharedFile = { path: "/storage/emulated/0/Download/x.pdf", rel: "x.pdf", size: 3, mtime: 1 };
	h.g.blobs.set(f.path, new Blob(["abc"]));
	h.f.take([file("a.txt", MiB)], 0, "drop");
	await flush();
	h.f.save(f);
	assert.equal(h.status.files, `not saved: ${FILES_RUN}`);
	await flush();
	assert.deepEqual(h.g.reads, []);
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	assert.equal(h.f.transferring(), undefined);
	h.g.heldReads = true;
	h.f.save(f);
	assert.equal(h.f.transferring(), FILES_RUN);
	await flush();
	h.f.take([file("b.txt", 1)], 0, "drop");
	assert.equal(h.status.files, `refused: ${FILES_RUN}`);
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files: [f], more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Download");
	assert.equal(h.status.files, `not saved: ${FILES_RUN}`);
	assert.equal(h.g.reads.length, 1, "Save all read nothing");
	h.g.readsWaiting.shift()!();
	await flush();
	h.tick(MOVE.flyMs + MOVE.closeMs);
	assert.equal(h.f.transferring(), undefined);
	assert.deepEqual(h.downloads.map((d) => d.name), ["x.pdf"]);
});

test("in: a folder is refused with FOLDER_REFUSED and its sibling files go in", async (t) => {
	const h = harness(t);
	h.f.take([file("notes.txt", 10)], 1, "drop");
	assert.equal(h.fileLines()[0], `refused: ${FOLDER_REFUSED}`);
	await flush();
	assert.deepEqual(h.g.sent, ["notes.txt"]);
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	assert.equal(h.status.files, "sent 1 file, 0.0 MiB in 0.0 s: notes.txt");
	// Folders alone: the refusal and nothing else.
	const moved = h.portals.length;
	h.f.take([], 2, "drop");
	assert.equal(h.status.files, `refused: ${FOLDER_REFUSED}`);
	await flush();
	assert.deepEqual([h.g.sent.length, h.portals.length], [1, moved]);
});

test("in: the ring shows only after 1000 ms; the tile says 'Sending NN%' of the whole transfer, then null", async (t) => {
	const h = harness(t);
	h.f.take([file("a.bin", 2 * MiB), file("b.bin", 2 * MiB)], 0, "drop");
	assert.equal(androidUi.get().filesTile, "Sending 0%");
	await flush();
	h.g.sends[0]!.o.onBytes(MiB);
	assert.equal(androidUi.get().filesTile, "Sending 25%");
	h.tick(MOVE.ringAfterMs - 1);
	assert.equal((androidUi.get().portal as { ring: boolean }).ring, false);
	h.tick(1);
	assert.equal((androidUi.get().portal as { ring: boolean }).ring, true);
	await sendAll(h.g.sends[0]!);
	h.g.sends[1]!.o.onBytes(MiB);
	assert.equal(androidUi.get().filesTile, "Sending 75%");
	assert.equal((androidUi.get().portal as { ring: boolean }).ring, true, "it stays");
	await sendAll(h.g.sends[1]!);
	assert.equal(androidUi.get().filesTile, "Sending 100%");
	h.tick(MOVE.beamMs + MOVE.closeMs);
	assert.equal(androidUi.get().filesTile, null);
	assert.deepEqual(h.tiles, ["Sending 0%", "Sending 25%", "Sending 50%", "Sending 75%", "Sending 100%", null]);
	// A transfer done sooner never shows the ring.
	h.f.take([file("c.bin", 10)], 0, "drop");
	await flush();
	h.tick(500);
	await sendAll(h.g.sends[2]!);
	h.tick(MOVE.ringAfterMs);
	const ringed = h.portals.filter((p) => p.kind === "in" && p.name === "c.bin" && p.ring);
	assert.deepEqual(ringed, []);
});

test("in: the first transfer that landed a file toasts FILES_KEEP once; the next does not; one refused for room does not", async (t) => {
	const h = harness(t);
	h.g.free = 0;
	h.f.take([file("a.bin", 10)], 0, "drop");
	await flush();
	h.tick(MOVE.closeMs);
	assert.deepEqual(h.toasts, []);
	h.g.free = 64 * GiB;
	h.f.take([file("a.bin", 10)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[0]!);
	assert.deepEqual(h.toasts, [{ msg: FILES_KEEP, stay: true }]);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	h.f.take([file("b.bin", 10)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[1]!);
	assert.equal(h.toasts.length, 1, "once a visit");
});

test("in: a transfer that set the 'files room' line toasts no FILES_KEEP (it would replace the save-limit toast); a later one under the limit does", async (t) => {
	const opt: { blocks?: number } = { blocks: 261_000 };
	const h = harness(t, opt);
	h.f.take([file("big.bin", 4 * MiB)], 0, "drop");
	await flush();
	assert.ok(h.status["files room"]);
	await sendAll(h.g.sends[0]!);
	assert.equal(h.f.runs[0]!.result, "done");
	assert.deepEqual(h.toasts, []);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	opt.blocks = undefined;
	h.f.take([file("small.txt", 10)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[1]!);
	assert.deepEqual(h.toasts, [{ msg: FILES_KEEP, stay: true }]);
});

test("in: an open Files list is read again once a file landed, its shown list kept until the answer", async (t) => {
	const h = harness(t);
	uiFiles({ filesOpen: true, filesTab: "Download", filesList: { tab: "Download", state: "ok", files: [], more: 0, guestNow: 1, at: 1 } });
	h.f.take([file("a.bin", 10)], 0, "drop");
	await flush();
	assert.equal(h.g.lists.length, 0);
	await sendAll(h.g.sends[0]!);
	assert.deepEqual(h.g.lists.map((l) => l.tab), ["Download"]);
	assert.equal(h.g.folders.length, 1, "and the six folders' counts");
	assert.equal(androidUi.get().filesList?.state, "ok", "no 'reading' flash");
	const a: SharedFile = { path: "/storage/emulated/0/Download/a.bin", rel: "a.bin", size: 10, mtime: 5 };
	h.g.lists[0]!.answer({ files: [a], more: 0, guestNow: 6 });
	await flush();
	assert.deepEqual(listed().files, [a]);
	// Closed Files: no read.
	uiFiles({ filesOpen: false });
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	h.f.take([file("b.bin", 10)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[1]!);
	assert.deepEqual([h.g.lists.length, h.g.folders.length], [1, 1]);
});

test("in: reduced motion: no suck and no beam steps; the HUD at the last byte plus 200 ms", async (t) => {
	const h = harness(t, { reduced: true });
	h.f.take([file("a.bin", MiB), file("b.bin", MiB)], 0, "drop");
	assert.equal((androidUi.get().portal as { step: string }).step, "send");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.tick(1200);
	h.g.sends[1]!.o.onBytes(MiB);
	h.g.sends[1]!.land();
	await flush();
	assert.equal((androidUi.get().portal as { step: string }).step, "close");
	assert.equal(androidUi.get().hud, null);
	h.tick(MOVE.fadeMs);
	assert.deepEqual(h.steps(), ["send", "close"]);
	const run = h.f.runs[0]!;
	assert.equal(run.hudAt! - run.lastByte!, MOVE.fadeMs);
	assert.deepEqual(pick(androidUi.get().hud), { title: "◇ TRANSFER COMPLETE ◇", line: "2 FILES → DOWNLOADS", tap: true, tone: "ok", where: "phone" });
	assert.deepEqual(androidUi.get().portal, CLOSED, "the portal faded out in fadeMs");
});

test("portal: there is no idle state; it shows only while files move", async (t) => {
	const h = harness(t);
	const was = androidUi.get();
	t.after(() => androidUi.set({ runningSince: was.runningSince, ended: was.ended, saving: was.saving, drop: null }));
	// A file drag over the page shows the stage's targets, never the portal.
	androidUi.set({ runningSince: 1, ended: false, saving: false });
	uiDrop({ targets: ["install", "download"], at: "download" });
	uiDrop(null);
	assert.equal(h.portals.length, 0, "no portal for a drag");
	// Files in: the portal from the take until its close, then closed.
	h.f.take([file("notes.txt", 10)], 0, "target");
	assert.equal(androidUi.get().portal.kind, "in");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.closeMs);
	assert.deepEqual(androidUi.get().portal, CLOSED);
	// A Save out: the same.
	const photo: SharedFile = { path: "/storage/emulated/0/Pictures/photo.jpg", rel: "photo.jpg", size: 10, mtime: 1 };
	h.g.blobs.set(photo.path, new Blob([new Uint8Array(10)]));
	h.f.save(photo);
	assert.equal(androidUi.get().portal.kind, "out");
	await flush();
	h.tick(MOVE.flyMs + MOVE.closeMs);
	assert.deepEqual(androidUi.get().portal, CLOSED);
	assert.deepEqual([...new Set(h.portals.map((p) => p.kind))], ["in", "closed", "out"]);
	// The store and the portal know no other state: nothing opens or closes an idle one.
	const mod = ui as Record<string, unknown>;
	assert.deepEqual([mod.openPortal, mod.closePortal], [undefined, undefined]);
	const store = readFileSync(new URL("../src/android-ui.ts", import.meta.url), "utf8");
	const union = store.slice(store.indexOf("export type PortalUi ="), store.indexOf(";\n", store.indexOf("export type PortalUi =")));
	assert.deepEqual([...union.matchAll(/\{ kind: "(\w+)"/g)].map((m) => m[1]), ["closed", "in", "out"]);
	const portal = readFileSync(new URL("../src/components/android/FilesPortal.tsx", import.meta.url), "utf8");
	assert.ok(!/"open"|PORTAL_IDLE|PORTAL_CHOOSE|filesinput|data-over/.test(portal));
});

test("hud: TAP TO OPEN after files went in; the stage message after a Save", async (t) => {
	const h = harness(t);
	const { FilesHud } = await loadTsx(new URL("../src/components/android/FilesHud.tsx", import.meta.url));
	const draw = (where: HudUi["where"]) => renderToStaticMarkup(createElement(FilesHud as (p: { where: HudUi["where"] }) => null, { where }));
	h.f.take([file("notes.txt", 10)], 0, "target");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs);
	// On the phone's screen: a button whose tap opens Download, in the HUD's mono, upper-case words.
	const phone = draw("phone");
	assert.match(phone, /^<button id="files-hud" type="button" class="files-hud" data-tone="ok" data-step="open">/);
	assert.ok(phone.includes(`◇ TRANSFER COMPLETE ◇<small>notes.txt → DOWNLOADS</small><span class="files-tap">${HUD_TAP}</span></button>`), phone);
	assert.equal(HUD_TAP, "TAP TO OPEN");
	assert.equal(draw("stage"), "");
	h.tick(MOVE.hudOpenMs + MOVE.hudMs + MOVE.hudEndMs);
	assert.equal(androidUi.get().hud, null);
	// After a Save: over the stage, with no tap.
	const photo: SharedFile = { path: "/storage/emulated/0/Pictures/photo.jpg", rel: "photo.jpg", size: 10, mtime: 1 };
	h.g.blobs.set(photo.path, new Blob([new Uint8Array(10)]));
	h.f.save(photo);
	await flush();
	h.tick(MOVE.flyMs);
	const stage = draw("stage");
	assert.match(stage, /^<div id="files-hud-stage" class="files-hud files-hud-stage" data-tone="ok" data-step="open" aria-hidden="true">/);
	assert.ok(stage.includes("◇ TRANSFER COMPLETE ◇<small>photo.jpg → YOUR COMPUTER</small></div>"), stage);
	assert.ok(!stage.includes(HUD_TAP));
	assert.equal(draw("phone"), "");
	// The look is today's: mono, bold, spaced.
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.match(css, /\n\.files-hud \{[^}]*font: 700 clamp\(13px, 3\.8cqw, 17px\)\/1\.6 var\(--font-mono\); letter-spacing: 2px;/);
});

test("out: a file over 1 GiB is not read: not saved: tooBigText; a Save reads, downloads under its name, flies out, the stage HUD 'photo.jpg → YOUR COMPUTER'", async (t) => {
	const h = harness(t);
	const big: SharedFile = { path: "/storage/emulated/0/Movies/film.mkv", rel: "film.mkv", size: SAVE_MAX + 1, mtime: 1 };
	h.f.save(big);
	assert.equal(h.status.files, `not saved: ${tooBigText(SAVE_MAX + 1)}`);
	assert.equal(h.status.files, "not saved: Too big to save from the page: 1.1 GB. One save can be up to 1 GB.");
	await flush();
	assert.deepEqual([h.g.reads, h.portals], [[], []]);

	const photo: SharedFile = { path: "/storage/emulated/0/Pictures/Screenshots/photo.jpg", rel: "Screenshots/photo.jpg", size: 2 * MiB, mtime: 1 };
	const blob = new Blob([new Uint8Array(2 * MiB)]);
	h.g.blobs.set(photo.path, blob);
	h.g.heldReads = true;
	h.f.save(photo);
	assert.deepEqual(androidUi.get().portal, { kind: "out", step: "read", name: "photo.jpg" });
	assert.equal(androidUi.get().filesSaving, photo.path);
	await flush();
	h.tick(1500);
	h.g.readsWaiting.shift()!();
	await flush();
	assert.equal(androidUi.get().filesSaving, null);
	assert.deepEqual(h.downloads, [{ blob, name: "photo.jpg" }]);
	assert.equal(h.status.files, "saved photo.jpg, 2.0 MiB (1.5 s)");
	assert.equal((androidUi.get().portal as { step: string }).step, "fly");
	h.tick(MOVE.flyMs);
	assert.deepEqual(h.steps(), ["read", "fly", "close"]);
	assert.deepEqual(pick(androidUi.get().hud), { title: "◇ TRANSFER COMPLETE ◇", line: "photo.jpg → YOUR COMPUTER", tap: false, tone: "ok", where: "stage" });
	const run = h.f.runs.at(-1)!;
	assert.deepEqual([run.dir, run.via, run.result, run.landed, run.bytes], ["out", "save", "done", ["photo.jpg"], 2 * MiB]);
	h.tick(MOVE.closeMs);
	assert.deepEqual(androidUi.get().portal, CLOSED);
	assert.equal(h.f.runs[0]!.result, "refused");
});

test("out: a file gone since the list: not saved: saveFailed(name, …No such file…), the stage HUD FAILED, no COMPLETE", async (t) => {
	const h = harness(t);
	const gone: SharedFile = { path: "/storage/emulated/0/Download/gone.jpg", rel: "gone.jpg", size: 10, mtime: 1 };
	h.f.save(gone);
	await flush();
	assert.equal(h.status.files, `not saved: ${saveFailed("gone.jpg", "cat: /storage/emulated/0/Download/gone.jpg: No such file or directory")}`);
	assert.deepEqual(h.opened().map(({ at: _, ...x }) => x), [{ title: "◇ TRANSFER FAILED ◇", line: FILES_SHORT.out, tap: false, tone: "warn", where: "stage" }]);
	assert.ok(!h.huds.some((x) => x.hud?.title.includes("COMPLETE")));
	assert.deepEqual(h.downloads, []);
	assert.deepEqual(h.steps(), ["read", "close"], "no fly");
	assert.equal(androidUi.get().filesSaving, null);
	assert.equal(h.f.runs[0]!.result, "failed");
});

test("out: Save all zips the tab's files as phone-Pictures.zip with their sub-paths; over 1 GiB in all is refused before a read (a file listed as 12 bytes and read as 10 is a 10-byte entry)", async (t) => {
	const h = harness(t);
	const made = new Date(2026, 11, 10, 14, 2, 4);
	const P = "/storage/emulated/0/Pictures";
	const files: SharedFile[] = [
		{ path: `${P}/a.png`, rel: "a.png", size: 12, mtime: made.getTime() / 1000 },
		{ path: `${P}/Screenshots/b.png`, rel: "Screenshots/b.png", size: 3, mtime: made.getTime() / 1000 + 0.5 },
	];
	h.g.blobs.set(files[0]!.path, new Blob([new Uint8Array(10).fill(1)]));
	h.g.blobs.set(files[1]!.path, new Blob(["png"]));
	uiFiles({ filesTab: "Pictures", filesList: { tab: "Pictures", state: "ok", files, more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Pictures");
	assert.deepEqual(androidUi.get().portal, { kind: "out", step: "read", name: "phone-Pictures.zip" });
	await flush();
	assert.deepEqual(h.g.reads, files.map((f) => f.path), "each read in turn");
	assert.equal(h.downloads.length, 1);
	const { blob, name } = h.downloads[0]!;
	assert.equal(name, "phone-Pictures.zip");
	const entries = await zipDirectory(blob);
	assert.deepEqual(entries.map((e) => [e.name, e.size]), [["a.png", 10], ["Screenshots/b.png", 3]]);
	assert.deepEqual(await bytes(await zipEntryStream(blob, entries[1]!)), new TextEncoder().encode("png"));
	const head = new DataView(await blob.slice(entries[0]!.localOffset, entries[0]!.localOffset + 30).arrayBuffer());
	assert.equal(head.getUint16(10, true), (14 << 11) | (2 << 5) | 2, "the DOS time of mtime");
	assert.equal(head.getUint16(12, true), ((2026 - 1980) << 9) | (12 << 5) | 10, "the DOS date of mtime");
	assert.match(h.status.files!, /^saved phone-Pictures\.zip, 0\.0 MiB \(0\.0 s\)$/);
	h.tick(MOVE.flyMs);
	assert.deepEqual(pick(androidUi.get().hud), { title: "◇ TRANSFER COMPLETE ◇", line: "phone-Pictures.zip → YOUR COMPUTER", tap: false, tone: "ok", where: "stage" });
	const run = h.f.runs[0]!;
	assert.deepEqual([run.via, run.files, run.landed], ["zip", ["a.png", "Screenshots/b.png"], ["phone-Pictures.zip"]]);
	h.tick(MOVE.closeMs);

	// Over 1 GiB in all, by the listed sizes: refused with tooBigText, nothing read.
	const many: SharedFile[] = [
		{ path: `${P}/x.mp4`, rel: "x.mp4", size: 700e6, mtime: 1 },
		{ path: `${P}/y.mp4`, rel: "y.mp4", size: 500e6, mtime: 1 },
	];
	uiFiles({ filesList: { tab: "Pictures", state: "ok", files: many, more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Pictures");
	assert.equal(h.status.files, "not saved: Too big to save from the page: 1.2 GB. One save can be up to 1 GB.");
	await flush();
	assert.equal(h.g.reads.length, 2, "no read");
	assert.equal(h.f.runs[1]!.result, "refused");
});

test("out: Save all stops at a file it cannot read and says which; files that grew past 1 GiB in all since the list are refused", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const files: SharedFile[] = [
		{ path: `${D}/a.txt`, rel: "a.txt", size: 1, mtime: 1 },
		{ path: `${D}/b.txt`, rel: "b.txt", size: 1, mtime: 1 },
	];
	h.g.blobs.set(files[0]!.path, new Blob(["a"]));
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files, more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Download");
	await flush();
	assert.equal(h.status.files, `not saved: ${saveFailed("phone-Download.zip", `b.txt: cat: ${D}/b.txt: No such file or directory`)}`);
	assert.deepEqual(h.downloads, []);
	assert.equal(pick(androidUi.get().hud)?.line, FILES_SHORT.out);
	h.tick(MOVE.closeMs);
	const huge = { size: SAVE_MAX } as Blob;
	h.g.blobs.set(files[0]!.path, huge);
	h.g.blobs.set(files[1]!.path, new Blob(["b"]));
	h.f.saveAll("Download");
	await flush();
	assert.equal(h.status.files, `not saved: ${tooBigText(SAVE_MAX + 1)}`);
	assert.deepEqual(h.downloads, []);
});

test("out: a read is capped while it runs: Save reads at most SAVE_MAX, Save all the rest of SAVE_MAX; a read stopped past it says tooBigText", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const grew: SharedFile = { path: `${D}/movie.mkv`, rel: "movie.mkv", size: 40e6, mtime: 1 };
	h.g.blobs.set(grew.path, new TooBigToRead(SAVE_MAX + 65536));
	h.f.save(grew);
	await flush();
	assert.deepEqual(h.g.maxes, [SAVE_MAX]);
	assert.equal(h.status.files, `not saved: ${tooBigText(SAVE_MAX + 65536)}`);
	assert.deepEqual(h.downloads, []);
	h.tick(MOVE.closeMs);
	const files: SharedFile[] = [
		{ path: `${D}/a.txt`, rel: "a.txt", size: 10, mtime: 1 },
		{ path: `${D}/b.mkv`, rel: "b.mkv", size: 10, mtime: 1 },
	];
	h.g.blobs.set(files[0]!.path, new Blob([new Uint8Array(10)]));
	h.g.blobs.set(files[1]!.path, new TooBigToRead(SAVE_MAX - 10 + 1));
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files, more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Download");
	await flush();
	assert.deepEqual(h.g.maxes.slice(1), [SAVE_MAX, SAVE_MAX - 10]);
	assert.equal(h.status.files, `not saved: ${tooBigText(SAVE_MAX + 1)}`);
	assert.deepEqual(h.downloads, []);
});

test("out: a failed Save or Save all reads the open tab again, so the next press sees the files as they are", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const gone: SharedFile = { path: `${D}/gone.jpg`, rel: "gone.jpg", size: 10, mtime: 1 };
	uiFiles({ filesOpen: true, filesTab: "Download", filesList: { tab: "Download", state: "ok", files: [gone], more: 0, guestNow: 0, at: 0 } });
	h.f.save(gone);
	await flush();
	assert.match(h.status.files!, /^not saved: /);
	assert.deepEqual(h.g.lists.map((l) => l.tab), ["Download"]);
	assert.equal(androidUi.get().filesList?.state, "ok", "the shown list stays until the answer");
	h.tick(MOVE.closeMs);
	h.f.saveAll("Download");
	await flush();
	assert.match(h.status.files!, /^not saved: /);
	assert.equal(h.g.lists.length, 2);
	// A Save that worked reads nothing again.
	h.tick(MOVE.closeMs);
	h.g.blobs.set(gone.path, new Blob(["x"]));
	h.f.save(gone);
	await flush();
	assert.match(h.status.files!, /^saved /);
	assert.equal(h.g.lists.length, 2);
});

test("out: a Save's download is released when the next Save or Save all starts reading, not before (the page holds one at a time)", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const a: SharedFile = { path: `${D}/a.mp4`, rel: "a.mp4", size: 3, mtime: 1 };
	const b: SharedFile = { path: `${D}/b.mp4`, rel: "b.mp4", size: 3, mtime: 1 };
	h.g.blobs.set(a.path, new Blob(["aaa"]));
	h.g.blobs.set(b.path, new Blob(["bbb"]));
	h.f.save(a);
	await flush();
	h.tick(MOVE.flyMs + MOVE.closeMs);
	assert.deepEqual(h.released, [], "the first download is kept until the next starts");
	h.g.heldReads = true;
	h.f.save(b);
	assert.deepEqual(h.released, ["a.mp4"], "released as the next Save starts, before its read");
	h.g.readsWaiting.shift()!();
	await flush();
	h.tick(MOVE.flyMs + MOVE.closeMs);
	h.g.heldReads = false;
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files: [a], more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Download");
	assert.deepEqual(h.released, ["a.mp4", "b.mp4"]);
	await flush();
	h.tick(MOVE.flyMs + MOVE.closeMs);
	// A Save refused before its read releases nothing.
	h.f.save({ ...a, size: SAVE_MAX + 1 });
	assert.deepEqual(h.released, ["a.mp4", "b.mp4"]);
	assert.deepEqual(h.downloads.map((d) => d.name), ["a.mp4", "b.mp4", "phone-Download.zip"]);
});

test("android.ts keeps a files download's URL for the flow to revoke", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const at = src.indexOf("const files = filesFlow({");
	const opts = src.slice(at, src.indexOf("});", at));
	assert.match(opts, /download: \(blob, name\) => \{\n\s*const url = downloadBlob\(blob, name, "file", true, false\);\n\s*return \(\) => URL\.revokeObjectURL\(url\);/);
});

test("list: a tab switched while its list loads: the late answer is dropped; the newest request wins", async (t) => {
	const h = harness(t);
	const one = (rel: string): SharedList => ({ files: [{ path: `/x/${rel}`, rel, size: 1, mtime: 1 }], more: 2, guestNow: 100 });
	h.f.list("Download");
	assert.deepEqual([androidUi.get().filesTab, androidUi.get().filesList], ["Download", { tab: "Download", state: "reading" }]);
	h.f.list("Pictures");
	assert.deepEqual(androidUi.get().filesList, { tab: "Pictures", state: "reading" });
	t.mock.timers.setTime(5000);
	h.g.lists[1]!.answer(one("p.png"));
	await flush();
	assert.deepEqual(androidUi.get().filesList, { tab: "Pictures", state: "ok", files: one("p.png").files, more: 2, guestNow: 100, at: 5000 });
	h.g.lists[0]!.answer(one("late.pdf"));
	await flush();
	assert.equal(listed().files[0]!.rel, "p.png", "Download's late answer is dropped");
	// The same tab twice: the older answer, arriving last, is dropped.
	h.f.list("Pictures");
	h.f.list("Pictures");
	h.g.lists[3]!.answer(one("new.png"));
	await flush();
	h.g.lists[2]!.answer(one("old.png"));
	await flush();
	assert.equal(listed().files[0]!.rel, "new.png");
	// A failed list says why; a list reads no room (the tree's read does).
	h.f.list("Music");
	h.g.lists[4]!.answer(new Error("find: Permission denied"));
	await flush();
	assert.deepEqual(androidUi.get().filesList, { tab: "Music", state: "error", why: "find: Permission denied" });
	assert.equal(h.g.frees, 0);
	// Before the machine: why it cannot list.
	const h3 = filesFlow({ status() {}, log() {}, toast() {}, busy: () => undefined, dataBlocks: () => undefined, download() {}, reduced: () => false, guest: h.g.guest });
	h3.list("Download");
	await flush();
	assert.deepEqual(androidUi.get().filesList, { tab: "Download", state: "error", why: FILES_NOT_READY });
});

test("list: find's words about subfolders it could not read are logged; the list shows what it printed", async (t) => {
	const h = harness(t);
	h.f.list("Music");
	h.g.lists[0]!.answer({ files: [], more: 0, guestNow: 1, skipped: "find: /storage/emulated/0/Music/x: Permission denied" });
	await flush();
	assert.equal(androidUi.get().filesList?.state, "ok");
	assert.deepEqual(h.logs, ["[files] list Music: find: /storage/emulated/0/Music/x: Permission denied"]);
});

/** The six folders' counts, in the tree's order (each file 10 bytes). */
const sixFolders = (...c: number[]): FolderCount[] => FILES_TABS.map((tab, i) => ({ tab, count: c[i] ?? 0, bytes: (c[i] ?? 0) * 10 }));

test("refresh: one read of the six folders and the room, and the open folder's files again; the shown tree and list stay until the answers", async (t) => {
	const h = harness(t);
	h.f.refresh();
	assert.deepEqual(androidUi.get().filesFolders, { state: "reading" });
	assert.equal(h.g.folders.length, 1);
	assert.deepEqual(h.g.lists.map((l) => l.tab), ["Download"], "the open folder");
	assert.deepEqual(androidUi.get().filesList, { tab: "Download", state: "reading" }, "nothing of it shown yet");
	h.g.folders[0]!.answer(sixFolders(2, 0, 4));
	h.g.lists[0]!.answer({ files: [], more: 0, guestNow: 1 });
	await flush();
	assert.deepEqual(androidUi.get().filesFolders, { state: "ok", folders: sixFolders(2, 0, 4), room: 64 * GiB - FILES_MARGIN });
	assert.equal(h.g.frees, 1);
	// Refresh: the shown tree and list stay until the new answers; the newest answer wins.
	const tree = androidUi.get().filesFolders, list = androidUi.get().filesList;
	h.f.refresh();
	h.f.refresh();
	assert.equal(androidUi.get().filesFolders, tree);
	assert.equal(androidUi.get().filesList, list);
	h.g.folders[2]!.answer(sixFolders(3));
	await flush();
	h.g.folders[1]!.answer(sixFolders(9));
	await flush();
	assert.deepEqual(androidUi.get().filesFolders, { state: "ok", folders: sixFolders(3), room: 64 * GiB - FILES_MARGIN });
	// No folder open: only the six folders are read.
	uiFiles({ filesTab: null });
	const lists = h.g.lists.length;
	h.f.refresh();
	assert.equal(h.g.lists.length, lists);
	// A failed read says why.
	h.g.folders.at(-1)!.answer(new Error("sh: find: not found"));
	await flush();
	assert.deepEqual(androidUi.get().filesFolders, { state: "error", why: "sh: find: not found" });
	// A failed room is null.
	const h2 = filesFlow({ status() {}, log() {}, toast() {}, busy: () => undefined, dataBlocks: () => undefined, download() {}, reduced: () => false, now: () => Date.now(),
		guest: { ...h.g.guest, freeBytes: async () => { throw new Error("df: gone"); } } });
	h2.ready(VM);
	h2.refresh();
	h.g.folders.at(-1)!.answer(sixFolders(1));
	await flush();
	assert.deepEqual(androidUi.get().filesFolders, { state: "ok", folders: sixFolders(1), room: null });
});

test("refresh: before the machine, or while busy(), no guest call: why, unless a tree is shown (it stays)", async (t) => {
	let busy: string | undefined;
	const h = harness(t, { ready: false, busy: () => busy });
	uiFiles({ filesTab: null });
	h.f.refresh();
	assert.deepEqual(androidUi.get().filesFolders, { state: "error", why: FILES_NOT_READY });
	h.f.ready(VM);
	busy = "a Save runs, and no new input reaches Android while it does; try again if the session goes on";
	h.f.refresh();
	assert.deepEqual(androidUi.get().filesFolders, { state: "error", why: busy });
	const shown = { state: "ok" as const, folders: sixFolders(1), room: 5 };
	uiFiles({ filesFolders: shown });
	h.f.refresh();
	await flush();
	assert.equal(androidUi.get().filesFolders, shown);
	assert.deepEqual([h.g.folders.length, h.g.lists.length, h.g.frees], [0, 0, 0]);
});

test("out: Get as .zip on a folder that is not open lists it first, then zips it; over 1 GiB listed is refused before a read; an empty one is not saved", async (t) => {
	const h = harness(t);
	const M = "/storage/emulated/0/Music";
	const files: SharedFile[] = [{ path: `${M}/a.mp3`, rel: "a.mp3", size: 3, mtime: 1 }, { path: `${M}/Live/b.mp3`, rel: "Live/b.mp3", size: 2, mtime: 1 }];
	for (const f of files) h.g.blobs.set(f.path, new Blob([new Uint8Array(f.size)]));
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files: [], more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Music");
	assert.deepEqual(androidUi.get().portal, { kind: "out", step: "read", name: "phone-Music.zip" });
	assert.deepEqual(h.g.lists.map((l) => l.tab), ["Music"], "listed first");
	h.g.lists[0]!.answer({ files, more: 0, guestNow: 1 });
	await flush();
	assert.deepEqual(h.g.reads, files.map((f) => f.path));
	assert.deepEqual((await zipDirectory(h.downloads[0]!.blob)).map((e) => [e.name, e.size]), [["a.mp3", 3], ["Live/b.mp3", 2]]);
	assert.deepEqual([h.f.runs[0]!.via, h.f.runs[0]!.files, h.downloads[0]!.name], ["zip", ["a.mp3", "Live/b.mp3"], "phone-Music.zip"]);
	assert.deepEqual([androidUi.get().filesTab, androidUi.get().filesList?.tab], ["Download", "Download"], "the open folder and its list stay");
	h.tick(MOVE.flyMs + MOVE.closeMs);
	// Listed over 1 GiB: refused before any file is read.
	h.f.saveAll("Movies");
	h.g.lists[1]!.answer({ files: [{ path: "/storage/emulated/0/Movies/x.mkv", rel: "x.mkv", size: SAVE_MAX + 1, mtime: 1 }], more: 0, guestNow: 1 });
	await flush();
	assert.equal(h.status.files, `not saved: ${tooBigText(SAVE_MAX + 1)}`);
	assert.equal(h.g.reads.length, 2, "nothing read");
	h.tick(MOVE.closeMs);
	// Nothing in it now: not saved, and it says so.
	h.f.saveAll("Documents");
	h.g.lists[2]!.answer({ files: [], more: 0, guestNow: 1 });
	await flush();
	assert.equal(h.status.files, `not saved: ${saveFailed("phone-Documents.zip", FILES_EMPTY)}`);
	assert.equal(h.downloads.length, 1);
});

test("out: Get as .zip zips every file past the list's 500: an open folder showing 500 of 700 is listed again up to ZIP_MAX_ENTRIES, and all 700 are zipped", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const all: SharedFile[] = Array.from({ length: 700 }, (_, i) => ({ path: `${D}/f${i}.txt`, rel: `f${i}.txt`, size: 1, mtime: 700 - i }));
	for (const f of all) h.g.blobs.set(f.path, new Blob(["x"]));
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files: all.slice(0, LIST_MAX), more: 200, guestNow: 0, at: 0 } });
	h.f.saveAll("Download");
	assert.deepEqual(h.g.lists.map((l) => [l.tab, l.max]), [["Download", ZIP_MAX_ENTRIES]], "the shown 500 are not all: listed again");
	h.g.lists[0]!.answer({ files: all, more: 0, guestNow: 1 });
	// 700 reads and a zip of 700: more turns than one flush.
	for (let i = 0; i < 100 && !h.downloads.length; i++) await flush();
	assert.equal(h.g.reads.length, 700);
	assert.equal((await zipDirectory(h.downloads[0]!.blob)).length, 700);
	assert.equal(h.status.files, "saved phone-Download.zip, 0.1 MiB (0.0 s)");
	assert.equal(h.f.runs[0]!.cut, undefined);
	h.tick(MOVE.flyMs);
	assert.equal(pick(androidUi.get().hud)?.line, "phone-Download.zip → YOUR COMPUTER");
	h.tick(MOVE.closeMs);
	// A folder that is not open is listed up to ZIP_MAX_ENTRIES too, never LIST_MAX.
	h.f.saveAll("Music");
	assert.deepEqual(h.g.lists.map((l) => [l.tab, l.max]).at(-1), ["Music", ZIP_MAX_ENTRIES]);
});

test("out: a Get as .zip cut by the zip's entry limit says the newest N of M in the files line and the HUD", async (t) => {
	const h = harness(t);
	const P = "/storage/emulated/0/Pictures";
	const four: SharedFile[] = Array.from({ length: 4 }, (_, i) => ({ path: `${P}/p${i}.png`, rel: `p${i}.png`, size: 2, mtime: 9 - i }));
	for (const f of four) h.g.blobs.set(f.path, new Blob(["pp"]));
	h.f.saveAll("Pictures");
	h.g.lists[0]!.answer({ files: four, more: 3, guestNow: 1 });
	await flush();
	assert.equal((await zipDirectory(h.downloads[0]!.blob)).length, 4);
	assert.deepEqual(h.f.runs[0]!.cut, { n: 4, of: 7 });
	assert.equal(h.status.files, `saved phone-Pictures.zip, 0.0 MiB (0.0 s): ${zipCut(4, 7)}`);
	assert.equal(zipCut(4, 7), "the newest 4 of 7 files");
	h.tick(MOVE.flyMs);
	assert.deepEqual(pick(androidUi.get().hud), { title: "◇ TRANSFER COMPLETE ◇", line: "THE NEWEST 4 OF 7 FILES → YOUR COMPUTER", tap: false, tone: "warn", where: "stage" });
	// The Transfers row, which stays after the HUD: done, and how many of the folder's files went in.
	const row = androidUi.get().transfers[0]!;
	assert.deepEqual([row.state, row.done, row.of, transferLine(row)], ["done", 4, 7, "4 of 7 files"]);
});

test("out: a running Get as .zip marks its folder (filesZip) until it ends, done or failed; a refused one never does", async (t) => {
	const h = harness(t);
	const M = "/storage/emulated/0/Movies";
	const a: SharedFile = { path: `${M}/a.mp4`, rel: "a.mp4", size: 1, mtime: 1 };
	h.g.blobs.set(a.path, new Blob(["a"]));
	h.g.heldReads = true;
	uiFiles({ filesTab: "Movies", filesList: { tab: "Movies", state: "ok", files: [a], more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Movies");
	assert.equal(androidUi.get().filesZip, "Movies", "from the press");
	await flush();
	assert.equal(androidUi.get().filesZip, "Movies", "while it reads");
	h.g.readsWaiting.shift()!();
	await flush();
	assert.equal(h.f.runs[0]!.result, "done");
	assert.equal(androidUi.get().filesZip, null);
	h.tick(MOVE.flyMs + MOVE.closeMs);
	h.g.heldReads = false;
	h.f.saveAll("Pictures");
	assert.equal(androidUi.get().filesZip, "Pictures");
	h.g.lists[0]!.answer(new Error("sh: find: not found"));
	await flush();
	assert.equal(h.f.runs[1]!.result, "failed");
	assert.equal(androidUi.get().filesZip, null);
	h.tick(MOVE.closeMs);
	uiFiles({ filesList: { tab: "Movies", state: "ok", files: [{ ...a, size: SAVE_MAX + 1 }], more: 0, guestNow: 0, at: 0 } });
	h.f.saveAll("Movies");
	assert.equal(h.f.runs[2]!.result, "refused");
	assert.equal(androidUi.get().filesZip, null);
});

test("out: Get as .zip is one Transfers row that counts files; its Cancel stops it between files, keeps no zip and frees the slot for a transfer and a phone save", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const files: SharedFile[] = ["a", "b", "c"].map((n, i) => ({ path: `${D}/${n}.txt`, rel: `${n}.txt`, size: 1, mtime: 3 - i }));
	for (const f of files) h.g.blobs.set(f.path, new Blob(["x"]));
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files, more: 0, guestNow: 0, at: 0 } });
	h.g.heldReads = true;
	h.f.saveAll("Download");
	const row = () => androidUi.get().transfers[0]!;
	const { id: _, ...first } = row();
	assert.deepEqual(first, { dir: "out", name: "phone-Download.zip", done: 0, total: 3, state: "running", unit: "files" });
	assert.equal(transferLine(row()), "0 of 3 files");
	await flush();
	h.g.readsWaiting.shift()!();
	await flush();
	assert.equal(transferLine(row()), "1 of 3 files");
	// Cancel while the second file is read: that read ends, no third read, no zip, no download.
	h.f.cancel();
	assert.equal(row().state, "running", "between files: the read that runs ends first");
	h.g.readsWaiting.shift()!();
	await flush();
	assert.deepEqual(h.g.reads, [files[0]!.path, files[1]!.path]);
	assert.deepEqual(h.downloads, []);
	assert.deepEqual([row().state, row().done, transferLine(row()), androidUi.get().transfers.length], ["cancelled", 2, "cancelled", 1]);
	assert.equal(h.f.runs[0]!.result, "cancelled");
	assert.equal(h.status.files, "cancelled phone-Download.zip after 2 of 3 files (0.0 s)");
	assert.deepEqual(h.opened().map(({ at: _, ...x }) => x), [{ title: "◇ TRANSFER CANCELLED ◇", line: "NO ZIP SAVED", tap: false, tone: "ok", where: "stage" }]);
	assert.deepEqual([androidUi.get().filesZip, androidUi.get().filesSaving], [null, null]);
	// The slot is free once its portal closed: files go in again, and a phone save (held while one runs) may run.
	h.tick(MOVE.closeMs);
	assert.equal(h.f.transferring(), undefined);
	h.f.take([file("d.txt", 10)], 0, "pick");
	await flush();
	assert.deepEqual([h.f.runs.at(-1)!.result, h.g.sent], ["running", ["d.txt"]]);
	assert.equal(androidUi.get().transfers.length, 2);
	// The files going in have no Cancel of the row's: only a zip counts files.
	assert.equal(androidUi.get().transfers[0]!.unit, undefined);
});

test("out: a Cancel during the last file's read, or while the zip is built, keeps no zip and ends the row cancelled", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const files: SharedFile[] = ["a", "b"].map((n, i) => ({ path: `${D}/${n}.txt`, rel: `${n}.txt`, size: 1, mtime: 2 - i }));
	const shown = () => uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files, more: 0, guestNow: 0, at: 0 } });
	const row = () => androidUi.get().transfers[0]!;
	for (const f of files) h.g.blobs.set(f.path, new Blob(["x"]));
	// The last file's read: Cancel while it runs; it ends, and nothing is zipped.
	shown();
	h.g.heldReads = true;
	h.f.saveAll("Download");
	await flush();
	h.g.readsWaiting.shift()!();
	await flush();
	h.f.cancel();
	h.g.readsWaiting.shift()!();
	await flush();
	assert.deepEqual([h.g.reads.length, h.downloads.length, row().state, h.f.runs[0]!.result], [2, 0, "cancelled", "cancelled"]);
	assert.equal(h.status.files, "cancelled phone-Download.zip after 2 of 2 files (0.0 s)");
	h.tick(MOVE.closeMs);
	// The build: every file read, the zip's CRCs still reading the last one when Cancel comes.
	h.g.heldReads = false;
	let built!: () => void;
	const gate = new Promise<void>((r) => (built = r));
	class Held extends Blob {
		override stream(): ReturnType<Blob["stream"]> {
			const s = super.stream();
			return new ReadableStream({ async start(c) { await gate; for await (const x of s) c.enqueue(x); c.close(); } });
		}
	}
	h.g.blobs.set(files[1]!.path, new Held(["x"]));
	shown();
	h.f.saveAll("Download");
	await flush();
	assert.deepEqual([h.g.reads.length, transferLine(row()), row().state], [4, "2 of 2 files", "running"], "both read, the zip being built");
	h.f.cancel();
	built();
	await flush();
	assert.deepEqual([h.downloads.length, row().state, h.f.runs[1]!.result], [0, "cancelled", "cancelled"]);
	assert.deepEqual(h.opened().map((x) => x.line), ["NO ZIP SAVED", "NO ZIP SAVED"]);
});

test("in: a send that fails ends the Transfers row failed", async (t) => {
	const h = harness(t);
	h.f.take([file("a.pdf", MiB), file("b.pdf", MiB)], 0, "pick");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.g.sends[1]!.o.onBytes(MiB / 2);
	h.g.sends[1]!.fail(new Error("write: No space left on device"));
	await flush();
	const row = androidUi.get().transfers[0]!;
	assert.deepEqual([row.state, row.done, transferLine(row), h.f.runs[0]!.result], ["failed", 1.5 * MiB, "failed", "failed"]);
});

test("in: the Transfers row fills by the bytes of all the files; a cancel leaves it cancelled, a phone without room failed", async (t) => {
	const h = harness(t);
	h.f.take([file("a.pdf", MiB), file("b.pdf", 3 * MiB)], 0, "drop");
	const row = () => androidUi.get().transfers[0]!;
	assert.deepEqual([row().dir, row().name, row().done, row().total, row().state], ["in", "2 files", 0, 4 * MiB, "running"]);
	await flush();
	await sendAll(h.g.sends[0]!);
	h.g.sends[1]!.o.onBytes(MiB);
	assert.equal(row().done, 2 * MiB, "the files sent, then the bytes of the one going");
	h.f.cancel();
	await flush();
	assert.deepEqual([row().state, row().done], ["cancelled", 2 * MiB]);
	h.tick(MOVE.closeMs);
	h.g.free = FILES_MARGIN + MiB;
	h.f.take([file("big.iso", 2 * MiB)], 0, "pick");
	await flush();
	assert.deepEqual([row().name, row().state, row().done], ["big.iso", "failed", 0]);
	assert.equal(androidUi.get().transfers.length, 2);
	// Refused before it started (one runs, the session ended): no row.
	h.f.take([file("c.pdf", MiB)], 0, "pick");
	assert.equal(androidUi.get().transfers.length, 2);
});

test("out: Get as .zip with an empty shown list never returns silently: the folder is listed again and what it holds is zipped", async (t) => {
	const h = harness(t);
	const D = "/storage/emulated/0/Download";
	const two: SharedFile[] = [{ path: `${D}/a.txt`, rel: "a.txt", size: 1, mtime: 2 }, { path: `${D}/b.txt`, rel: "b.txt", size: 1, mtime: 1 }];
	for (const f of two) h.g.blobs.set(f.path, new Blob(["x"]));
	uiFiles({ filesTab: "Download", filesList: { tab: "Download", state: "ok", files: [], more: 0, guestNow: 0, at: 0 }, filesFolders: { state: "ok", folders: sixFolders(2), room: null } });
	h.f.saveAll("Download");
	assert.equal(h.f.runs.length, 1, "a run from the press");
	assert.deepEqual(h.g.lists.map((l) => l.tab), ["Download"]);
	h.g.lists[0]!.answer({ files: two, more: 0, guestNow: 1 });
	await flush();
	assert.deepEqual((await zipDirectory(h.downloads[0]!.blob)).map((e) => e.name), ["a.txt", "b.txt"]);
	assert.equal(h.f.runs[0]!.result, "done");
});

test("openDownloads: a tap on the HUD opens Download (after the pending INDEX), then the HUD goes", async (t) => {
	const h = harness(t);
	h.f.take([file("a.txt", 10)], 0, "drop");
	await flush();
	await sendAll(h.g.sends[0]!);
	h.tick(MOVE.suckMs + MOVE.beamMs + MOVE.hudOpenMs);
	assert.equal(androidUi.get().hud?.step, "show");
	let indexEnds = () => {};
	h.g.openWaits = new Promise<void>((r) => { indexEnds = r; });
	h.f.openDownloads();
	await flush();
	assert.equal(androidUi.get().hud?.step, "show", "the HUD stays while INDEX runs");
	indexEnds();
	await flush();
	assert.equal(h.g.opened, 1);
	assert.equal(androidUi.get().hud?.step, "end");
	h.tick(MOVE.hudEndMs);
	assert.equal(androidUi.get().hud, null);
	// A HUD that a newer one replaced while Download opened stays.
	uiHud({ title: "x", line: "y", tap: true, tone: "ok", where: "phone", step: "show", id: 999 });
	let ends2 = () => {};
	h.g.openWaits = new Promise<void>((r) => { ends2 = r; });
	h.f.openDownloads();
	await flush();
	uiHud({ title: "x2", line: "y2", tap: true, tone: "ok", where: "phone", step: "show", id: 1000 });
	ends2();
	await flush();
	assert.equal(androidUi.get().hud?.id, 1000);
	uiHud(null);
	uiPortal(CLOSED);
});

test("list and the HUD's tap ask busy(): no guest call while a save of the phone runs or after the session ended; a quiet re-read is skipped", async (t) => {
	let busy: string | undefined = "a Save runs, and no new input reaches Android while it does; try again if the session goes on";
	const h = harness(t, { busy: () => busy });
	h.f.list("Pictures");
	await flush();
	assert.deepEqual(h.g.lists, []);
	assert.deepEqual(androidUi.get().filesList, { tab: "Pictures", state: "error", why: busy });
	h.f.openDownloads();
	await flush();
	assert.equal(h.g.opened, 0);
	assert.equal(h.status.files, `refused: ${busy}`);
	// A failed Save's quiet re-read while busy: nothing runs and the shown list stays.
	const shown = { tab: "Download" as const, state: "ok" as const, files: [], more: 0, guestNow: 1, at: 1 };
	uiFiles({ filesOpen: true, filesTab: "Download", filesList: shown });
	busy = undefined;
	h.f.save({ path: "/storage/emulated/0/Download/x", rel: "x", size: 1, mtime: 1 });
	busy = "this session has ended; reload the page to send files";
	await flush();
	assert.deepEqual(h.g.lists, []);
	assert.equal(androidUi.get().filesList, shown);
});

test("openDownloads: taps while one open is pending run am start once", async (t) => {
	const h = harness(t);
	let ends = () => {};
	h.g.openWaits = new Promise<void>((r) => { ends = r; });
	h.f.openDownloads();
	h.f.openDownloads();
	await flush();
	ends();
	await flush();
	assert.equal(h.g.opened, 1);
	h.g.openWaits = null;
	h.f.openDownloads();
	await flush();
	assert.equal(h.g.opened, 2, "a tap after it ended opens again");
});

test("shortReason: room, idle, read and the phone's own refusal", () => {
	assert.equal(shortReason(new Error("cat: xwrite: No space left on device")), FILES_SHORT.room);
	assert.equal(shortReason(new Error("write failed: ENOSPC")), FILES_SHORT.room);
	assert.equal(shortReason(new Error(filesIdle(600_000))), FILES_SHORT.idle);
	assert.equal(shortReason(new Error(`${filesIdle(60_000)}; also: could not remove x`)), FILES_SHORT.idle);
	assert.equal(shortReason(new Error(filesUnread("No space left.pdf", "after 1.0 MiB: The file could not be read"))), FILES_SHORT.read, "the browser's words win over a file's name");
	assert.equal(shortReason(new DOMException("The requested file could not be read", "NotReadableError")), FILES_SHORT.read);
	assert.equal(shortReason(new DOMException("A requested file or directory could not be found", "NotFoundError")), FILES_SHORT.read);
	assert.equal(shortReason(new Error("a.pdf and a (1).pdf to a (999).pdf are taken")), FILES_SHORT.phone);
	assert.equal(shortReason("exit 1"), FILES_SHORT.phone);
	assert.equal(shortReason(undefined), FILES_SHORT.phone);
});
