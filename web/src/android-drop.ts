// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What a drop on the android page is. A file drag shows the stage's targets (DropTargets.tsx): Install the app and Add
// to Download for one app (.apk, .apks, .xapk, .apkm), else Add to Download alone (dropTargetsOf; while dragged, the
// browser tells each item's type but no name: dragTargets). A drop on Install the app goes to the install path of android-apk.ts, as a pick does;
// on Add to Download, or on the Files panel's drop area, every file goes into the phone's Download folder, app files too;
// outside a target, today's default: an app file (APK, XAPK and so on, or a saved phone's file) keeps the install path
// and any other file goes in (routeDrop, splitDrop). A folder is counted and refused (a dropped folder reads as one
// empty file, so it is told apart by its entry while the drop event runs). dragWatch tells the page when a drag is over
// it and over which target: it counts dragenter and dragleave (no use of relatedTarget, which Safari leaves out), and
// closes at depth 0, with a quiet timer on dragover as the fallback for a leave the browser never sent.
import { isSaveFile } from "./wasmdroid-file.ts";

const APP_FILE = /\.(apk|apks|xapk|apkm|aab)$/i;
/** An app the stage's Install the app takes: an .aab is no install format and a saved phone's file loads instead. */
const INSTALLABLE = /\.(apk|apks|xapk|apkm)$/i;

/** True for a file the install path takes: an app or bundle by its name, or a saved phone's file. */
export const isAppKind = (name: string): boolean => APP_FILE.test(name) || isSaveFile(name);

/** The stage's drop targets: Install the app, Add to Download. */
export type DropTarget = "install" | "download";
/** What a drag or a drop is over: a stage target, the Files panel's drop area (its drop goes to Download; it lights no target), or neither. */
export type DropAt = DropTarget | "files" | null;
/** A file drag over the page: the targets it shows and the one under the pointer. */
export type DropUi = { readonly targets: readonly DropTarget[]; readonly at: DropTarget | null };

const BOTH: readonly DropTarget[] = ["install", "download"];
const DOWNLOAD: readonly DropTarget[] = ["download"];
/** The targets for a drop of `names`: one app (.apk, .apks, .xapk, .apkm) alone, both; anything else, or more than one app, Add to Download. */
export const dropTargetsOf = (names: readonly string[]): readonly DropTarget[] => (names.length === 1 && INSTALLABLE.test(names[0]!) ? BOTH : DOWNLOAD);

/** The types an app may have while dragged: an APK's, or none or a generic one (a bundle has no type of its own). */
const APP_TYPES = new Set(["application/vnd.android.package-archive", "application/octet-stream", ""]);
/**
 * The targets while a drag is over the page: its names come only with the drop, its items' types before, so each file
 * item stands in by its type, one an app file may have as an app (the drop's names then decide where it goes).
 */
export function dragTargets(dt: { readonly items?: ArrayLike<{ readonly kind: string; readonly type: string }> }): readonly DropTarget[] {
	return dropTargetsOf(Array.from(dt.items ?? []).filter((it) => it.kind === "file").map((it) => (APP_TYPES.has(it.type) ? ".apk" : "")));
}

/**
 * Where a drop's `files` (its folders left out) go, dropped on `target` (null: outside the targets): every one into
 * Download (download); to the install path (install: on Install the app all of them, which refuses what is no app with
 * its own words; outside, the app files, the rest into Download); one saved phone's file alone to the page's load
 * (load); or nowhere, only folders came (refuse: the files flow says why).
 */
export function routeDrop(target: DropTarget | null, files: readonly File[]): "install" | "download" | "load" | "refuse" {
	if (!files.length) return "refuse";
	if (target === "download") return "download";
	if (files.length === 1 && isSaveFile(files[0]!.name)) return "load";
	return target === "install" || files.some((f) => isAppKind(f.name)) ? "install" : "download";
}

export interface DropItem {
	readonly file: File;
	readonly dir: boolean;
}

/** The files of a drop, each with whether it is a folder. Call it while the drop event runs: the entries die after it. */
export function dropItems(dt: DataTransfer): DropItem[] {
	if (!dt.items) return Array.from(dt.files ?? [], (file) => ({ file, dir: false }));
	const out: DropItem[] = [];
	for (const it of Array.from(dt.items)) {
		if (it.kind !== "file") continue;
		const dir = !!it.webkitGetAsEntry?.()?.isDirectory;
		const file = it.getAsFile();
		if (file) out.push({ file, dir });
	}
	return out;
}

/** A drop's files outside a target by where they go: `app` to the install path, `other` into the phone; folders only counted. */
export function splitDrop(items: readonly DropItem[]): { app: File[]; other: File[]; folders: number } {
	const app: File[] = [], other: File[] = [];
	let folders = 0;
	for (const { file, dir } of items) {
		if (dir) folders++;
		else if (isAppKind(file.name)) app.push(file);
		else other.push(file);
	}
	return { app, other, folders };
}

/** The quiet timer: well past the 350 ms ± 200 ms between dragover events, so a still pointer on a busy page never closes it. */
export const DRAG_QUIET_MS = 1000;

/** Where a file drag is: over a stage target, elsewhere on the page, or gone (null). */
export type DragOver = DropTarget | "page" | null;

/**
 * Where a file drag is: `on` is called on a change only. enter/leave count dragenter and dragleave events and close
 * at depth 0; over (dragover) names the place and re-arms the quiet timer, whose end closes the watch; dropped closes at once.
 */
export function dragWatch(on: (over: DragOver) => void, quietMs = DRAG_QUIET_MS): {
	enter(where: DropTarget | "page"): void;
	leave(): void;
	over(where: DropTarget | "page"): void;
	dropped(): void;
} {
	let depth = 0, at: DragOver = null, timer: ReturnType<typeof setTimeout> | undefined;
	const set = (v: DragOver) => {
		if (v === at) return;
		at = v;
		on(v);
	};
	const close = () => {
		depth = 0;
		clearTimeout(timer);
		timer = undefined;
		set(null);
	};
	const over = (where: DropTarget | "page") => {
		clearTimeout(timer);
		timer = setTimeout(close, quietMs);
		set(where);
	};
	return {
		enter(where) {
			depth++;
			over(where);
		},
		leave() {
			if (depth > 0 && --depth === 0) close();
		},
		over,
		dropped: close,
	};
}
