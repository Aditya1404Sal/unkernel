// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Drags over the file views. An element with data-drop-dir (a view, a folder
// in it, a place, a breadcrumb) takes drops into that folder of the guest:
// files of the host (copied in), and the views' own files, moved, or copied
// with Ctrl (Option on a Mac) and linked with Ctrl-Shift or Alt; without a
// key they are moved only within the home folder, and copied from and to
// anywhere else. data-drop-over marks the element a drag is over.
// A view's files also carry their paths as text and as a uri-list, so a
// terminal or a Wayland app takes them too. drop.ts, which has the window's
// drag listeners, asks here first for such elements.
import { dirName, isInside } from "../core/index.ts";
import { onFolderDrops } from "../drop.ts";
import { shellQuote } from "../upload.ts";
import { APPLE } from "../wm.ts";
import { put, upload, writable } from "./actions.ts";
import { APPS, FILES_MIME, filesReady, isTrash, places$ } from "./service.ts";

/** The files of a drag that started in a view, until it ends. */
let dragged: { paths: string[]; apps: boolean } | null = null;
let over: Element | null = null;

const mark = (el: Element | null): void => {
	if (el === over) return;
	over?.removeAttribute("data-drop-over");
	over = el;
	over?.setAttribute("data-drop-over", "");
};

/** A view's dragstart: `paths` of the folder `dir`. */
export function startDrag(dt: DataTransfer, paths: string[], dir: string): void {
	dragged = { paths, apps: dir === APPS };
	dt.effectAllowed = "all";
	dt.setData(FILES_MIME, JSON.stringify(paths));
	dt.setData("text/uri-list", paths.map((p) => `file://${p.split("/").map(encodeURIComponent).join("/")}`).join("\r\n"));
	dt.setData("text/plain", `${paths.map(shellQuote).join(" ")} `);
}

type Op = "copy" | "move" | "link";
function opFor(ev: DragEvent, dir: string): Op | null {
	if (!dragged) return null;
	const { paths, apps } = dragged;
	if (isTrash(dir)) return apps || paths.every((p) => dirName(p) === dir) ? null : "move";
	// Not into itself, nor where it is.
	if (paths.some((p) => isInside(dir, p))) return null;
	const op: Op = (APPLE ? ev.altKey : ev.ctrlKey && !ev.shiftKey) ? "copy" : (APPLE ? ev.ctrlKey : (ev.ctrlKey && ev.shiftKey) || ev.altKey) ? "link" : apps ? "copy" : "move";
	if (op !== "move") return op;
	if (paths.every((p) => dirName(p) === dir)) return null;
	const home = places$.get().places?.home ?? "/";
	return [dir, ...paths].every((p) => isInside(p, home)) || ev.shiftKey ? "move" : "copy";
}

export function initFileDrops(): void {
	addEventListener("dragend", () => { dragged = null; mark(null); }, true);
	onFolderDrops({
		over(el, ev) {
			const dir = el?.getAttribute("data-drop-dir"), host = ev.dataTransfer!.types.includes("Files");
			const op = !el || !dir || !filesReady() ? null : host && !dragged ? (writable(dir) ? "copy" : null) : writable(dir) || isTrash(dir) ? opFor(ev, dir) : null;
			mark(op ? el : null);
			return op;
		},
		drop(el, ev) {
			mark(null);
			const dir = el.getAttribute("data-drop-dir")!, mine = dragged, op = mine && opFor(ev, dir);
			dragged = null;
			if (mine) { if (op && (writable(dir) || isTrash(dir))) void put(op, mine.paths, dir); return; }
			const list = [...ev.dataTransfer!.files];
			if (list.length) void upload(list, dir);
		},
	});
}
