// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The file views' context menus (Menu.tsx): of the selection, and of the
// folder itself (a press on no file). The Files windows and the desktop's
// icons have the same ones but for what makes no sense on either.
import { archiveStem, baseName, classOf, dirName, type FileEntry } from "../../core/index.ts";
import {
	compress, copySelection, download, emptyTrash, extract, makeNew, paste, pickUpload, remove, restore, startRename, toDesktop, writable,
} from "../../files/actions.ts";
import { openEntries, openWith$, properties$, runInTerminal, terminalIn } from "../../files/open.ts";
import { APPS, clipboard, files, isTrash, refreshPanes, toggleHidden, type Pane } from "../../files/service.ts";
import { openFiles, openViewer } from "../../files/window.ts";
import { KW } from "../../kw.ts";
import { APPLE } from "../../wm.ts";
import { CopyIcon, FilesIcon, PlusIcon, PromptIcon, RebootIcon } from "../icons.tsx";
import type { MenuEntry } from "../Menu.tsx";

const MOD = APPLE ? "⌘" : "Ctrl-";

function copyPaths(paths: readonly string[]): void {
	navigator.clipboard?.writeText(paths.join("\n")).then(() => KW.ui?.toast(paths.length === 1 ? "Path copied" : "Paths copied"), () => KW.ui?.toast("The browser did not allow copying"));
}
/** Without separators at the ends or doubled. */
const tidy = (items: (MenuEntry | false)[]): MenuEntry[] => {
	const out: MenuEntry[] = [];
	for (const it of items) if (it !== false && (it !== null || (out.length && out[out.length - 1] !== null))) out.push(it);
	while (out.length && out[out.length - 1] === null) out.pop();
	return out;
};
/** What is needed less often, behind one item: the menus stay short enough for a phone. */
const moreOf = (items: (MenuEntry | false)[]): MenuEntry => ({ label: "More…", run: () => {}, more: tidy(items) });

/** The selection's menu. */
export function selectionMenu(pane: Pane): MenuEntry[] {
	const all = pane.view.selection(), es = files(all), { path: dir } = pane.view.state$.get();
	const one: FileEntry | undefined = all.length === 1 ? all[0] : undefined;
	const open: MenuEntry = { label: one?.app ? "Launch" : "Open", keys: "Enter", run: () => void openEntries(all, pane) };
	if (!es.length) return [open];
	const paths = es.map((e) => e.path);
	if (isTrash(dir)) {
		return [
			{ label: "Restore", run: () => void restore(paths) },
			{ label: "Delete Permanently…", keys: "Delete", run: () => void remove(pane) },
			null,
			{ label: "Properties", disabled: !one, run: () => properties$.set({ entry: one! }) },
		];
	}
	const inApps = dir === APPS, file = one?.kind === "file", cls = one && classOf(one);
	return tidy([
		open,
		one?.kind === "dir" && !pane.desktop && { label: "Open in New Window", icon: <FilesIcon />, run: () => openFiles(one.path) },
		!!file && !one.app && { label: "Open With…", run: () => openWith$.set({ entry: one }) },
		!inApps && !!file && archiveStem(one.name) !== null && { label: "Extract Here", run: () => void extract(pane, one) },
		null,
		!inApps && { label: "Cut", keys: `${MOD}X`, run: () => copySelection(pane, "cut") },
		{ label: "Copy", icon: <CopyIcon />, keys: `${MOD}C`, run: () => copySelection(pane, "copy") },
		!inApps && { label: "Rename…", keys: "F2", disabled: !one, run: () => startRename(pane) },
		!inApps && { label: "Move to Trash", keys: "Delete", run: () => void remove(pane) },
		null,
		moreOf([
			one?.kind === "dir" && { label: "Open Terminal Here", icon: <PromptIcon />, run: () => void terminalIn(one.path) },
			!!file && (!!one.app || cls === "program") && { label: "Edit as Text", run: () => openViewer(one, "text") },
			!!file && one.exec && !one.app && cls !== "program" && { label: "Run in Terminal", icon: <PromptIcon />, run: () => void runInTerminal([one.path], dirName(one.path), one.name) },
			{ label: paths.length === 1 ? "Copy Path" : "Copy Paths", run: () => copyPaths(paths) },
			!inApps && { label: "Compress", run: () => void compress(pane) },
			!pane.desktop && { label: "Add to Desktop", run: () => void toDesktop(es) },
			{ label: "Save to This Computer", run: () => download(paths) },
			null,
			{ label: "Properties", keys: "Alt-Enter", disabled: !one, run: () => properties$.set({ entry: one! }) },
		]),
	]);
}

/** What is made in a folder: the folder's menu's first items, the bare desktop's too (DesktopMenu.tsx). */
export function newItems(pane: Pane): MenuEntry[] {
	return [
		{ label: "New Folder", icon: <PlusIcon />, run: () => void makeNew(pane, "folder") },
		{ label: "New File", run: () => void makeNew(pane, "file") },
		{ label: "Paste", keys: `${MOD}V`, disabled: !clipboard.state$.get().op, run: () => void paste(pane) },
	];
}
/** A folder's own menu. */
export function folderMenu(pane: Pane): MenuEntry[] {
	const { path, hidden, all } = pane.view.state$.get();
	const reload: MenuEntry = { label: "Reload", icon: <RebootIcon />, keys: "F5", run: () => void refreshPanes() };
	if (path === APPS) return [reload];
	if (isTrash(path)) return [{ label: "Empty Trash…", disabled: !all.length, run: () => void emptyTrash() }, null, reload];
	return tidy([
		...(writable(path) ? newItems(pane) : []),
		null,
		{ label: "Upload Files…", run: () => pickUpload(path) },
		{ label: hidden ? "Hide Hidden Files" : "Show Hidden Files", keys: `${MOD}H`, run: () => toggleHidden(pane) },
		null,
		moreOf([
			{ label: "Open Terminal Here", icon: <PromptIcon />, run: () => void terminalIn(path) },
			{ label: "Select All", keys: `${MOD}A`, run: () => pane.view.selectAll() },
			reload,
			path !== "/" && {
				label: "Properties",
				run: () => properties$.set({ entry: { name: baseName(path), path, kind: "dir", link: false, size: 0, mtime: 0, mode: 0, owner: "", group: "", exec: false } }),
			},
		]),
	]);
}
