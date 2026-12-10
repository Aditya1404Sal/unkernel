// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What a drop on the android page is: an app file (APK, XAPK and so on, or a saved phone's file) keeps the install
// path of android-apk.ts; any other file goes into the phone's Download folder; a folder is counted and refused
// (a dropped folder reads as one empty file, so it is told apart by its entry while the drop event runs). Dropped on
// the files portal, every file goes in, app files too. dragWatch tells the page when a drag is over it: it counts
// dragenter and dragleave (no use of relatedTarget, which Safari leaves out), and closes at depth 0, with a quiet
// timer on dragover as the fallback for a leave the browser never sent.
import { isSaveFile } from "./wasmdroid-file.ts";

const APP_FILE = /\.(apk|apks|xapk|apkm|aab)$/i;

/** True for a file the install path takes: an app or bundle by its name, or a saved phone's file. */
export const isAppKind = (name: string): boolean => APP_FILE.test(name) || isSaveFile(name);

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

/** The drop's files by where they go: `app` to the install path, `other` into the phone; folders only counted. */
export function splitDrop(items: readonly DropItem[], onPortal: boolean): { app: File[]; other: File[]; folders: number } {
	const app: File[] = [], other: File[] = [];
	let folders = 0;
	for (const { file, dir } of items) {
		if (dir) folders++;
		else if (!onPortal && isAppKind(file.name)) app.push(file);
		else other.push(file);
	}
	return { app, other, folders };
}

/** The quiet timer: well past the 350 ms ± 200 ms between dragover events, so a still pointer on a busy page never closes it. */
export const DRAG_QUIET_MS = 1000;

export type DragOver = "portal" | "page" | null;

/**
 * Where a file drag is: `on` is called on a change only. enter/leave count dragenter and dragleave events and close
 * at depth 0; over (dragover) names the place and re-arms the quiet timer, whose end closes the watch; dropped closes at once.
 */
export function dragWatch(on: (over: DragOver) => void, quietMs = DRAG_QUIET_MS): {
	enter(where: "portal" | "page"): void;
	leave(): void;
	over(where: "portal" | "page"): void;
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
	const over = (where: "portal" | "page") => {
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
