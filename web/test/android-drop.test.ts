// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's drop routing (src/android-drop.ts) without a DOM: which dropped files are app
// files and which go into the phone (splitDrop), how a drop's items are read (dropItems), and when a drag is over
// the page (dragWatch, on fake timers).
//
//   node --test web/test/android-drop.test.ts
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dragWatch, dropItems, DRAG_QUIET_MS, isAppKind, splitDrop, type DragOver, type DropItem } from "../src/android-drop.ts";

const file = (name: string) => new File([new Uint8Array(8)], name);
const items = (...specs: Array<string | { dir: string }>): DropItem[] =>
	specs.map((s) => (typeof s === "string" ? { file: file(s), dir: false } : { file: file(s.dir), dir: true }));
const names = (fs: File[]) => fs.map((f) => f.name);

test("isAppKind: app and bundle names in any case, and a saved phone's file; nothing else", () => {
	for (const n of ["a.apk", "B.APKS", "c.xapk", "d.apkm", "e.aab", "p.wasmdroid", "P.WasmDroid"]) assert.equal(isAppKind(n), true, n);
	for (const n of ["photo.jpg", "app.zip", "README", "a.apk.txt", "apk", "x.apkx"]) assert.equal(isAppKind(n), false, n);
});

test("splitDrop on the phone: app files and a saved phone's file take today's path; the rest go in; folders counted", () => {
	const s = splitDrop(items("a.apk", "B.APKS", "c.xapk", "d.apkm", "e.aab", "p.wasmdroid", "photo.jpg", "doc.pdf", "app.zip", "README", { dir: "Holiday" }), false);
	assert.deepEqual(names(s.app), ["a.apk", "B.APKS", "c.xapk", "d.apkm", "e.aab", "p.wasmdroid"]);
	assert.deepEqual(names(s.other), ["photo.jpg", "doc.pdf", "app.zip", "README"]);
	assert.equal(s.folders, 1);
});

test("splitDrop on the portal: every file goes in, app files too; folders counted", () => {
	const s = splitDrop(items("a.apk", "p.wasmdroid", "photo.jpg", { dir: "One" }, { dir: "Two" }), true);
	assert.deepEqual(names(s.app), []);
	assert.deepEqual(names(s.other), ["a.apk", "p.wasmdroid", "photo.jpg"]);
	assert.equal(s.folders, 2);
});

test("dropItems: a directory entry is a folder; string items are left out; no items: the files, none a folder", () => {
	const entry = (isDirectory: boolean) => ({ isDirectory });
	const dt = {
		items: [
			{ kind: "file", getAsFile: () => file("photo.jpg"), webkitGetAsEntry: () => entry(false) },
			{ kind: "string", getAsFile: () => null, webkitGetAsEntry: () => null },
			{ kind: "file", getAsFile: () => file("Holiday"), webkitGetAsEntry: () => entry(true) },
			{ kind: "file", getAsFile: () => file("old.txt") },
		],
		files: [],
	} as unknown as DataTransfer;
	assert.deepEqual(dropItems(dt).map((i) => [i.file.name, i.dir]), [["photo.jpg", false], ["Holiday", true], ["old.txt", false]]);
	const plain = { files: [file("a.apk"), file("b.jpg")] } as unknown as DataTransfer;
	assert.deepEqual(dropItems(plain).map((i) => [i.file.name, i.dir]), [["a.apk", false], ["b.jpg", false]]);
});

test("dragWatch: one call per change; enter and leave are counted, and a nested leave keeps it open; depth 0 closes", () => {
	const seen: DragOver[] = [];
	const w = dragWatch((o) => void seen.push(o));
	w.enter("page");
	w.over("page");
	w.enter("portal"); // into a child: the page's leave comes after it
	w.leave();
	assert.deepEqual(seen, ["page", "portal"], "depth 1 left: still open");
	w.leave();
	assert.deepEqual(seen, ["page", "portal", null]);
	w.leave(); // a stray leave does nothing
	assert.deepEqual(seen, ["page", "portal", null]);
});

test("dragWatch: a drop closes at once; the timer is only a fallback: 1000 ms with no dragover closes (well past dragover's 350 ms ± 200 ms on a busy page), a dragover re-arms it", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	assert.equal(DRAG_QUIET_MS, 1000);
	const seen: DragOver[] = [];
	const w = dragWatch((o) => void seen.push(o));
	w.enter("page");
	t.mock.timers.tick(900);
	w.over("portal");
	t.mock.timers.tick(900);
	assert.deepEqual(seen, ["page", "portal"], "re-armed by the dragover");
	t.mock.timers.tick(100);
	assert.deepEqual(seen, ["page", "portal", null], "1000 ms quiet closes");
	w.enter("page");
	w.dropped();
	assert.deepEqual(seen, ["page", "portal", null, "page", null]);
	t.mock.timers.tick(1000);
	assert.equal(seen.length, 5, "the dropped watch's timer is gone");
	mock.timers.reset();
});

test("android.ts opens the portal by a drag only on a wide page with the phone running, the session going on and no save running", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /if \(ui\.layout === "wide" && ui\.runningSince !== null && !ui\.ended && !ui\.saving\) openPortal\("drag", over === "portal"\);/);
});
