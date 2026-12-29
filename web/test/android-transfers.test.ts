// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the Transfers tab (src/android-transfers.ts, the store's transfers, BottomPanel.tsx's pane): a file
// in, a Save out and an APK install each make one row in the page store, the list keeps the newest 50, a row's line,
// the names stay plain text and out of the status file, and the tab's count is the running ones. Without a DOM or a
// kernel: files-flow.ts and android-apk.ts against fake guests, the pane drawn with React's server renderer.
//
//   node --test web/test/android-transfers.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import type { SharedFile } from "../src/android-files.ts";
import { statusDownload } from "../src/android-status.ts";
import { TRANSFERS_MAX, transferLine, transferRow, transfersRunning, type Transfer } from "../src/android-transfers.ts";
import { APK_ROW_END, apkInstall } from "../src/android-apk.ts";
import { agentOf, androidUi, phoneDebugOf, startTransfer } from "../src/android-ui.ts";
import { MOVE, filesFlow, type FilesGuest } from "../src/files-flow.ts";
import { transfersTabLabel } from "../src/wasmdroid-text.ts";
import { loadTsx } from "./load-tsx.ts";

const VM = {} as KernelHandle;
const MiB = 1048576;
const flush = async () => {
	for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A row without its id. */
const bare = ({ id: _, ...t }: Transfer) => t;
const BENCH = androidUi.get().bench;
const reset = () => androidUi.set({ transfers: [], bench: { ...BENCH }, layout: "stack", portal: { kind: "closed" }, hud: null, filesSaving: null, filesZip: null });

/** A fake guest whose sends and reads go at once, their bytes told as they go. */
const guest = (): Partial<FilesGuest> => ({
	freeBytes: async () => 64 * 1024 * MiB,
	sendFile: async (_v, f, o) => {
		o.onBytes(f.size / 2);
		o.onBytes(f.size);
		return f.name;
	},
	readShared: async (_v, f, o) => {
		o?.onBytes?.(f.size);
		return new Blob([new Uint8Array(f.size)]);
	},
	indexing: () => false,
});

/** A machine that answers an APK install as Android does for an app with no launcher activity. */
function apkVm() {
	let lists = 0;
	const text = (t: string) => new ReadableStream<Uint8Array>({ start(c) { if (t) c.enqueue(new TextEncoder().encode(t)); c.close(); } });
	const done = (stdout: string): Promise<ExecResult> => Promise.resolve({ stdout, stderr: "", exitCode: 0 } as ExecResult);
	return {
		exec: (_cmd: string, args: string[]) => done(args.join(" ") === "package list packages -f" ? (lists++ ? "package:/data/app/~~A1==/a.b-B2==/base.apk=a.b" : "") : "No activity found\n"),
		spawn: () => Promise.resolve({
			stdin: new WritableStream(), stdout: text("Success\n"), stderr: text(""), ended: Promise.resolve({ type: "exit", code: 0 }), kill: () => {},
		}),
	} as unknown as KernelHandle;
}
/** apkInstall on stand-in page elements; its `document` (for the drop's listeners) goes when the test ends. */
function apkPage(t: { after: (f: () => void) => void }) {
	const g = globalThis as { document?: unknown };
	const had = "document" in g, was = g.document;
	g.document ??= { addEventListener: () => {} };
	t.after(() => {
		if (had) g.document = was;
		else delete g.document;
	});
	let change = () => {};
	const input = { files: null as unknown, value: "", addEventListener: (t: string, f: () => void) => { if (t === "change") change = f; } };
	const apk = apkInstall({
		zone: { contains: () => false, classList: { toggle() {}, remove() {} } } as unknown as HTMLElement, input: input as unknown as HTMLInputElement,
		setBusy: () => {}, status: () => {}, log: () => {}, transfer: startTransfer,
	});
	return { apk, pick: (f: File) => { input.files = [f]; change(); } };
}

test("transferLine: MB done of MB, files done of files, and the ends' words", () => {
	const t = (o: Partial<Transfer>): Transfer => ({ id: 1, dir: "in", name: "made-up.bin", done: 0, total: 0, state: "running", ...o });
	assert.equal(transferLine(t({ done: 18e6, total: 300e6 })), "18 MB of 300 MB");
	assert.equal(transferLine(t({ done: 0, total: 300e6 })), "0 MB of 300 MB");
	assert.equal(transferLine(t({ done: 200e3, total: 412e3 })), "200 KB of 412 KB", "under 10 MB the file sizes' words");
	assert.equal(transferLine(t({ done: 1.4e6, total: 4.2e6 })), "1.4 MB of 4.2 MB");
	assert.equal(transferLine(t({ unit: "files", done: 120, total: 600 })), "120 of 600 files");
	assert.equal(transferLine(t({ unit: "files", done: 0, total: 1 })), "0 of 1 file");
	assert.equal(transferLine(t({ unit: "files", done: 0, total: 0 })), "listing files", "a folder still being listed");
	assert.equal(transferLine(t({ unit: "files", done: 6000, total: 65534 })), "6,000 of 65,534 files");
	// A zip the entry limit cut says how many of the folder's files went in, not a bare "done".
	assert.equal(transferLine(t({ unit: "files", state: "done", done: 65534, total: 65534, of: 70000 })), "65,534 of 70,000 files");
	assert.equal(transferLine(t({ state: "done", done: 412e3, total: 412e3 })), "done");
	assert.equal(transferLine(t({ state: "failed", done: 2e6, total: 9e6 })), "failed");
	assert.equal(transferLine(t({ state: "cancelled", unit: "files", done: 2, total: 9 })), "cancelled");
	assert.equal(TRANSFERS_MAX, 50);
});

test("transfers: a file in, a Save out and an APK install each make one row; 51 transfers keep 50", async (t) => {
	t.after(reset);
	reset();
	// The APK install: its busy state is a row, into the phone, by the bytes the install sends.
	const p = apkPage(t);
	p.apk.ready(apkVm());
	p.pick(new File([new Uint8Array(4096)], "made-up-app.apk"));
	for (let i = 0; i < 50 && p.apk.runs[0]?.result === "running"; i++) await sleep(10);
	assert.equal(p.apk.runs[0]!.result, "no-icon");
	assert.deepEqual(androidUi.get().transfers.map(bare), [{ dir: "in", name: "made-up-app.apk", done: 4096, total: 4096, state: "done" }]);

	// A file in, then a Save of a phone's file out: one row each, newest first.
	t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
	const f = filesFlow({ status() {}, log() {}, toast() {}, busy: () => undefined, dataBlocks: () => undefined, download: () => {}, reduced: () => false, guest: guest(), now: () => Date.now() });
	f.ready(VM);
	f.take([new File([new Uint8Array(3 * MiB)], "made-up-notes.txt")], 0, "pick");
	const sending = androidUi.get().transfers[0]!;
	assert.deepEqual(bare(sending), { dir: "in", name: "made-up-notes.txt", done: 0, total: 3 * MiB, state: "running" }, "a row from the start");
	await flush();
	for (let i = 0; i < MOVE.suckMs + MOVE.beamMs + MOVE.closeMs + 100; i++) t.mock.timers.tick(1);
	await flush();
	assert.equal(f.transferring(), undefined);
	const photo: SharedFile = { path: "/storage/emulated/0/Pictures/made-up-photo.jpg", rel: "made-up-photo.jpg", size: 2 * MiB, mtime: 1 };
	f.save(photo);
	await flush();
	const rows = androidUi.get().transfers;
	assert.deepEqual(rows.map(bare), [
		{ dir: "out", name: "made-up-photo.jpg", done: 2 * MiB, total: 2 * MiB, state: "done" },
		{ dir: "in", name: "made-up-notes.txt", done: 3 * MiB, total: 3 * MiB, state: "done" },
		{ dir: "in", name: "made-up-app.apk", done: 4096, total: 4096, state: "done" },
	]);
	assert.ok(rows[0]!.id > rows[1]!.id && rows[1]!.id > rows[2]!.id, "each its own id, newest first");
	assert.equal(rows[1]!.id, sending.id, "the row is updated in place");

	// 51 more: the newest 50 stay; a running one's progress keeps its place.
	const handles = Array.from({ length: 51 }, (_, i) => startTransfer({ dir: "in", name: `made-up-${i}.txt`, total: 10 }));
	const list = androidUi.get().transfers;
	assert.equal(list.length, 50);
	assert.deepEqual([list[0]!.name, list[49]!.name], ["made-up-50.txt", "made-up-1.txt"]);
	handles[50]!.progress(5);
	assert.deepEqual([androidUi.get().transfers.length, androidUi.get().transfers[0]!.done], [50, 5]);
	handles[50]!.end("done");
	assert.deepEqual(bare(androidUi.get().transfers[0]!), { dir: "in", name: "made-up-50.txt", done: 10, total: 10, state: "done" });
	assert.equal(transfersRunning(androidUi.get().transfers), 49);
	// The oldest, no longer kept, stays out: its progress and its end change nothing.
	const kept = androidUi.get().transfers;
	handles[0]!.progress(5);
	handles[0]!.end("done");
	assert.equal(androidUi.get().transfers, kept);
	assert.ok(!kept.some((r) => r.name === "made-up-0.txt"));
});

test("transferRow: a row is put when it starts and ends, and on progress only when its whole percent, its count of files or its total changes", () => {
	const puts: Array<[Transfer, boolean]> = [];
	const bytes = transferRow((t, added) => void puts.push([t, added]), { dir: "in", name: "made-up.bin", total: 1000 });
	for (const done of [1, 5, 9, 10, 11, 19, 20]) bytes.progress(done);
	assert.deepEqual(puts.map(([t, added]) => [t.done, added]), [[0, true], [10, false], [20, false]], "1% steps of 1000 bytes");
	bytes.progress(20, 2000);
	assert.deepEqual(puts.at(-1)!.map((x) => (typeof x === "boolean" ? x : x.total)), [2000, false], "a total once known");
	bytes.end("done");
	bytes.end("failed");
	bytes.progress(1500);
	assert.deepEqual([puts.length, puts.at(-1)![0].state, puts.at(-1)![0].done], [5, "done", 2000], "one end, whole; nothing after it");
	puts.length = 0;
	const files = transferRow((t, added) => void puts.push([t, added]), { dir: "out", name: "made-up.zip", total: 0, unit: "files" });
	files.progress(0, 600);
	for (const done of [1, 1, 2]) files.progress(done);
	files.end("done", 900);
	assert.deepEqual(puts.map(([t]) => [t.done, t.total]), [[0, 0], [0, 600], [1, 600], [2, 600], [600, 600]], "each file counts");
	assert.equal(puts.at(-1)![0].of, 900);
});

test("transfers: an install's row ends done once installed, failed for a refusal, a failure or an end that said none", () => {
	assert.deepEqual(APK_ROW_END, { opened: "done", "no-icon": "done", installed: "done", failed: "failed", refused: "failed", running: "failed" });
	const src = readFileSync(new URL("../src/android-apk.ts", import.meta.url), "utf8");
	assert.equal(src.match(/row\?\.end\(/g)?.length, 1);
	assert.match(src, /row\?\.end\(APK_ROW_END\[r\.result\]\);/);
});

/** BottomPanel drawn with the store as it is. */
async function bottom(): Promise<string> {
	const m = await loadTsx(new URL("../src/components/android/BottomPanel.tsx", import.meta.url));
	return renderToStaticMarkup(createElement(m.BottomPanel as () => null));
}
const row = (o: Partial<Transfer> & { id: number }): Transfer => ({ dir: "in", name: "made-up.bin", done: 0, total: 100, state: "running", ...o });

test("transfers: names are plain text and never in the status file", async (t) => {
	t.after(reset);
	const ODD = "<img src=x onerror=alert(1)>.apk", SECRET = "made-up-private-name.zip";
	androidUi.set({ transfers: [row({ id: 2, dir: "out", name: SECRET, unit: "files", done: 3, total: 9 }), row({ id: 1, name: ODD, state: "done", done: 100 })], bench: { ...BENCH, bottom: "transfers", bottomOpen: true } });
	const html = await bottom();
	const pane = html.slice(html.indexOf('<div id="pane-transfers"'));
	assert.ok(pane.includes("&lt;img src=x onerror=alert(1)&gt;.apk"), "escaped as text");
	assert.ok(!pane.includes("<img"), "no element from a name");
	assert.ok(pane.includes(SECRET));
	assert.ok(!/dangerouslySetInnerHTML/.test(readFileSync(new URL("../src/components/android/BottomPanel.tsx", import.meta.url), "utf8")));

	// The status file as android.ts makes it (the store's Debug and AI state) holds no transfer's name.
	let saved: Blob | null = null;
	const vm = { exec: async () => ({ stdout: "", stderr: "", exitCode: 0 }) } as unknown as KernelHandle;
	const s = statusDownload({
		phone: () => 0, vm: () => vm, state: () => ({ ...phoneDebugOf(androidUi.get()), device: { ...phoneDebugOf(androidUi.get()).device, read: true } }),
		agent: () => agentOf(androidUi.get(), 0), facts: async () => ({ what: "status", page: "http://127.0.0.1/android.html", ua: "test", screen: "1x1@1", time: "2026-12-30T00:00:00.000Z" }),
		device: async () => {}, res: () => "1080", recentLog: async () => null, lan: () => null, save: (b) => void (saved = b),
	});
	await s.download();
	const text = await saved!.text();
	for (const name of [ODD, SECRET, "made-up"]) assert.ok(!text.includes(name), name);
	// Neither the status file's module nor android.ts's wiring of it reads the transfers; the page's records do not keep them.
	assert.ok(!readFileSync(new URL("../src/android-status.ts", import.meta.url), "utf8").includes("transfers"));
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const wiring = page.slice(page.indexOf("const statusSession = statusDownload({"), page.indexOf("setStatusApi(statusSession);"));
	assert.ok(wiring.length > 0 && !wiring.includes("transfers"));
	assert.ok(!/\b(page|facts|state)\.transfers\b/.test(page), "not in window.android");
});

test("transfers: the tab's count shows the running ones", async (t) => {
	t.after(reset);
	androidUi.set({
		transfers: [
			row({ id: 5, dir: "out", name: "made-up.zip", unit: "files", done: 3, total: 9 }), row({ id: 4, name: "made-up-a.mp4", done: 18e6, total: 300e6 }),
			row({ id: 3, state: "done", done: 100 }), row({ id: 2, state: "failed" }), row({ id: 1, state: "cancelled" }),
		],
		bench: { ...BENCH, bottom: "transfers", bottomOpen: true },
	});
	const html = await bottom();
	const tab = /<button id="tab-transfers"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";
	assert.match(tab, /aria-label="Transfers, 2 running"/);
	assert.match(tab, /<span class="b-tab-n" data-tone="plain" aria-hidden="true">2<\/span>/);
	assert.equal(transfersTabLabel(0), "Transfers");
	// The count is not the Crashes' red: its own rule paints with no signal colour.
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const plain = /#android \.b-tab-n\[data-tone="plain"\] \{([^}]*)\}/.exec(bench)?.[1] ?? "";
	assert.match(plain, /background: var\(--sub-2\)/);
	assert.ok(!/var\(--(err|ok|ai|warn)\)/.test(plain), plain);
	// A zip the entry limit cut: its line in the warning colour, as its HUD's.
	androidUi.set({ transfers: [row({ id: 6, dir: "out", name: "made-up.zip", unit: "files", state: "done", done: 4, total: 4, of: 7 })] });
	const cut = await bottom();
	assert.match(cut, /<li class="b-xfer" data-state="done" data-cut="true">[\s\S]*?<span class="b-xfer-line b-mono">4 of 7 files<\/span>/);
	androidUi.set({ transfers: [row({ id: 5, dir: "out", name: "made-up.zip", unit: "files", done: 3, total: 9 }), row({ id: 4, name: "made-up-a.mp4", done: 18e6, total: 300e6 }),
		row({ id: 3, state: "done", done: 100 }), row({ id: 2, state: "failed" }), row({ id: 1, state: "cancelled" })] });
	const html2 = await bottom();
	assert.ok(!html2.includes("data-cut"));
	// Each row: its direction, name, fill line and line; Cancel only on the running zip.
	const pane = html.slice(html.indexOf('<div id="pane-transfers"'));
	const items = [...pane.matchAll(/<li class="b-xfer" data-state="(\w+)"[^>]*>([\s\S]*?)<\/li>/g)];
	assert.deepEqual(items.map((m) => m[1]), ["running", "running", "done", "failed", "cancelled"]);
	assert.deepEqual(items.map((m) => /<span class="b-xfer-line b-mono">([^<]*)<\/span>/.exec(m[2]!)?.[1]), ["3 of 9 files", "18 MB of 300 MB", "done", "failed", "cancelled"]);
	assert.deepEqual(items.map((m) => /aria-label="([^"]+)"/.exec(m[2]!)?.[1]), ["To your computer", "Into the phone", "Into the phone", "Into the phone", "Into the phone"]);
	assert.deepEqual(items.map((m) => (m[2]!.match(/class="b-fill"/g) ?? []).length), [1, 1, 1, 1, 1]);
	assert.deepEqual(items.map((m) => m[2]!.includes(">Cancel</button>")), [true, false, false, false, false]);
	// None running: no count.
	androidUi.set({ transfers: [row({ id: 1, state: "done", done: 100 })] });
	const none = /<button id="tab-transfers"[^>]*>[\s\S]*?<\/button>/.exec(await bottom())?.[0] ?? "";
	assert.ok(!none.includes("b-tab-n"), none);
	assert.match(none, /aria-label="Transfers"/);
});
