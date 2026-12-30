// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's drop routing (src/android-drop.ts) without a DOM: the stage's targets for a drop
// (dropTargetsOf) and for a drag, whose names the browser keeps until the drop (dragTargets), where a drop goes
// (routeDrop), which dropped files are app files and which go into the phone outside a target (splitDrop), how a drop's
// items are read (dropItems), and when a drag is over the page and which target it is over (dragWatch, on fake timers).
//
//   node --test web/test/android-drop.test.ts
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dragTargets, dragWatch, dropItems, dropTargetsOf, DRAG_QUIET_MS, isAppKind, routeDrop, splitDrop, type DragOver, type DropItem } from "../src/android-drop.ts";

const file = (name: string) => new File([new Uint8Array(8)], name);
const items = (...specs: Array<string | { dir: string }>): DropItem[] =>
	specs.map((s) => (typeof s === "string" ? { file: file(s), dir: false } : { file: file(s.dir), dir: true }));
const names = (fs: File[]) => fs.map((f) => f.name);

test("isAppKind: app and bundle names in any case, and a saved phone's file; nothing else", () => {
	for (const n of ["a.apk", "B.APKS", "c.xapk", "d.apkm", "e.aab", "p.wasmdroid", "P.WasmDroid"]) assert.equal(isAppKind(n), true, n);
	for (const n of ["photo.jpg", "app.zip", "README", "a.apk.txt", "apk", "x.apkx"]) assert.equal(isAppKind(n), false, n);
});

test("splitDrop outside a target: app files and a saved phone's file take today's path; the rest go in; folders counted", () => {
	const s = splitDrop(items("a.apk", "B.APKS", "c.xapk", "d.apkm", "e.aab", "p.wasmdroid", "photo.jpg", "doc.pdf", "app.zip", "README", { dir: "Holiday" }));
	assert.deepEqual(names(s.app), ["a.apk", "B.APKS", "c.xapk", "d.apkm", "e.aab", "p.wasmdroid"]);
	assert.deepEqual(names(s.other), ["photo.jpg", "doc.pdf", "app.zip", "README"]);
	assert.equal(s.folders, 1);
});

test("dropTargetsOf: one app (.apk, .apks, .xapk, .apkm) alone shows Install the app and Add to Download; anything else, Add to Download", () => {
	for (const n of ["a.apk", "B.APKS", "c.xapk", "d.apkm", "E.ApkM"]) assert.deepEqual(dropTargetsOf([n]), ["install", "download"], n);
	// An .aab and a saved phone's file are no app to install from the stage: Add to Download alone (outside a target they keep today's path).
	for (const n of ["e.aab", "p.wasmdroid", "photo.jpg", "app.zip", "README", "a.apk.txt"]) assert.deepEqual(dropTargetsOf([n]), ["download"], n);
	assert.deepEqual(dropTargetsOf(["a.apk", "b.xapk"]), ["download"], "two apps");
	assert.deepEqual(dropTargetsOf(["a.apk", "photo.jpg"]), ["download"], "an app with another file");
	assert.deepEqual(dropTargetsOf([]), ["download"]);
});

test("dragTargets: the browser hides a drag's names, so one file item whose type an app may have stands for an app", () => {
	const dt = (...types: Array<string | null>) => ({ items: types.map((type) => (type === null ? { kind: "string", type: "text/plain" } : { kind: "file", type })) });
	// An APK's type, or none or a generic one (bundles, saved phones and folders have no type of their own).
	for (const type of ["application/vnd.android.package-archive", "", "application/octet-stream"]) assert.deepEqual(dragTargets(dt(type)), ["install", "download"], type);
	for (const type of ["image/jpeg", "application/zip", "application/pdf", "text/plain"]) assert.deepEqual(dragTargets(dt(type)), ["download"], type);
	assert.deepEqual(dragTargets(dt("", "")), ["download"], "two files");
	assert.deepEqual(dragTargets(dt("", null)), ["install", "download"], "a string item is no file");
	assert.deepEqual(dragTargets({}), ["download"], "a browser that lists no items");
});

test("routeDrop: Add to Download takes every file; Install the app the install path, a saved phone's file its load; outside, today's default", () => {
	const fs = (...n: string[]) => n.map(file);
	assert.equal(routeDrop("download", fs("a.apk")), "download");
	assert.equal(routeDrop("download", fs("p.wasmdroid")), "download");
	assert.equal(routeDrop("install", fs("a.apk")), "install");
	assert.equal(routeDrop("install", fs("photo.jpg")), "install", "the install path refuses it with its own words");
	assert.equal(routeDrop("install", fs("p.wasmdroid")), "load");
	assert.equal(routeDrop(null, fs("a.apk")), "install");
	assert.equal(routeDrop(null, fs("a.apk", "photo.jpg")), "install", "the app installs, the photo goes in");
	assert.equal(routeDrop(null, fs("p.wasmdroid")), "load");
	assert.equal(routeDrop(null, fs("photo.jpg")), "download");
	for (const t of ["install", "download", null] as const) assert.equal(routeDrop(t, []), "refuse", `${t}: only folders`);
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
	w.enter("install"); // into a child: the page's leave comes after it
	w.leave();
	assert.deepEqual(seen, ["page", "install"], "depth 1 left: still open");
	w.leave();
	assert.deepEqual(seen, ["page", "install", null]);
	w.leave(); // a stray leave does nothing
	assert.deepEqual(seen, ["page", "install", null]);
});

test("dragWatch: a drop closes at once; the timer is only a fallback: 1000 ms with no dragover closes (well past dragover's 350 ms ± 200 ms on a busy page), a dragover re-arms it", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	assert.equal(DRAG_QUIET_MS, 1000);
	const seen: DragOver[] = [];
	const w = dragWatch((o) => void seen.push(o));
	w.enter("page");
	t.mock.timers.tick(900);
	w.over("download");
	t.mock.timers.tick(900);
	assert.deepEqual(seen, ["page", "download"], "re-armed by the dragover");
	t.mock.timers.tick(100);
	assert.deepEqual(seen, ["page", "download", null], "1000 ms quiet closes");
	w.enter("page");
	w.dropped();
	assert.deepEqual(seen, ["page", "download", null, "page", null]);
	t.mock.timers.tick(1000);
	assert.equal(seen.length, 5, "the dropped watch's timer is gone");
	mock.timers.reset();
});

test("android.ts: a file drag goes to the store's drop targets (uiDrop), never to the portal", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /\n\tdrag: uiDrop,\n/);
	assert.ok(!/openPortal|closePortal/.test(src));
});
