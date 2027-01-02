// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The Files windows (components/files/FilesApp.tsx is their body): the
// guest's files, one folder per window, as many windows as wanted. The first
// has the id "files" (the app's Dock tile: apps/system/files.ts), the others
// files-2 and on. And the windows of files opened by the page itself
// (components/files/Viewer.tsx): view-1 and on, one per file.
import { createElement } from "react";
import type { AppMeta } from "../apps/types.ts";
import { baseName, type FileEntry } from "../core/index.ts";
import { FilesApp } from "../components/files/FilesApp.tsx";
import { Viewer, type ViewKind } from "../components/files/Viewer.tsx";
import { FilesIcon } from "../components/icons.tsx";
import { hideDisplay } from "../display.ts";
import { wm } from "../wm.ts";

export const FILES_WIN = "files";
/** The windows' descriptor, and the Files page app's. */
export const FILES: AppMeta = { id: "files", title: "Files", glyph: FilesIcon };
const EDITOR: AppMeta = { id: "editor", title: "Editor", glyph: FilesIcon }, VIEWER: AppMeta = { id: "viewer", title: "Viewer", glyph: FilesIcon };

/** A new Files window on `path` (default: the home folder), with `select` selected. */
export function openFiles(path?: string, select?: readonly string[]): void {
	hideDisplay();
	let id = FILES_WIN;
	for (let n = 2; wm.get(id); n++) id = `${FILES_WIN}-${n}`;
	wm.open({ id, meta: FILES, dockId: `dock-${id}`, minW: 300, minH: 220, w: 860, h: 540, content: createElement(FilesApp, { id, path, select }) });
}
/** The app's tile: the window there is, else a new one. */
export function showFiles(): void {
	const open = wm.list().filter((w) => w.meta === FILES);
	if (!open.length) { openFiles(); return; }
	hideDisplay();
	const top = wm.focused();
	wm.focus((open.find((w) => w.id === top) ?? open[open.length - 1]!).id);
}

let views = 0;
const viewed = new Map<string, string>();
/** Show a file in the page's editor or viewer; one already open comes to the front. */
export function openViewer(e: FileEntry, kind: ViewKind): void {
	hideDisplay();
	const at = viewed.get(e.path);
	if (at && wm.get(at)) { wm.focus(at); return; }
	const id = `view-${++views}`;
	viewed.set(e.path, id);
	const size = kind === "audio" ? { w: 420, h: 150 } : { w: 760, h: 520 };
	wm.open({
		id, meta: kind === "text" ? EDITOR : VIEWER, title: baseName(e.path), dockId: `dock-${id}`, minW: 260, minH: 120, ...size,
		content: createElement(Viewer, { id, entry: e, kind }),
	});
}
