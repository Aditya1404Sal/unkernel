// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// What the page's file views share (the Files windows, files/window.ts; the
// desktop's icons, components/files/DesktopFiles.tsx), on the running guest:
// - places$: where the user's folders are, read once per page (loadPlaces());
// - guestFs: the guest as the core's FileSystem, with one more folder, APPS:
//   the guest's applications (their .desktop files, wherever they are);
// - a Pane: a folder view with what the actions (files/actions.ts) need of
//   it: the entry being renamed, whether it is the desktop's;
// - the views' freshness: after an operation of the page's every pane lists
//   again (refreshPanes()); what the guest changes by itself is seen by
//   comparing the shown folders' change times every WATCH_MS, in one
//   vm.exec() for all of them, while the page is visible, the machine runs
//   (not held) and a pane shows. A file that only grows changes no folder:
//   its size is the last listing's until Reload (F5);
// - clipboard: Cut and Copy, for all of them.
import { createFileClipboard, createFolderView, createStore, joinPath, type FileEntry, type FileSystem, type FolderView, type Sort, type SortKey } from "../core/index.ts";
import { KW } from "../kw.ts";
import { store } from "../prefs.ts";
import type { KernelHandle } from "../sdk.ts";
import { isHeld, isRunning, ui$, type UiState } from "../store.ts";
import { folderStamps, GuestFileError, listApps, listFolder, NOT_FOUND, readPlaces, type Places } from "./guest.ts";

/** How often the shown folders' change times are read. */
const WATCH_MS = 3000;
/** The desktop alone (it is always shown): only every so many rounds, so an idle guest stays idle. */
const DESK_ROUNDS = 3;
/** The folder of the guest's applications: a place of the page's, not a path of the guest. */
export const APPS = "apps:";

/** Files can be listed and changed now: the system runs and is not held. */
export const filesReady = (s: UiState = ui$().get()): boolean => isRunning(s) && !isHeld(s) && !!KW.vm;

/** The running guest; throws why there is none. */
export function guest(): KernelHandle {
	if (!filesReady()) throw new Error(isHeld(ui$().get()) ? "The system is paused" : "The system is not running");
	return KW.vm as KernelHandle;
}

// ---- places -------------------------------------------------------------------

export const places$ = createStore<{ places: Places | null }>({ places: null });
let reading: Promise<Places> | null = null;
/** The user's folders, read on first use (again after a failure). */
export function loadPlaces(): Promise<Places> {
	return (reading ??= (async () => {
		try {
			const places = await readPlaces(guest());
			places$.set({ places });
			return places;
		} catch (e) {
			reading = null;
			throw e;
		}
	})());
}
/** The trash's folder of files (what its window lists). */
export const trashDir = (p: Places): string => joinPath(p.trash, "files");
/** This folder is the trash. */
export const isTrash = (path: string): boolean => { const p = places$.get().places; return !!p && path === trashDir(p); };

/** The guest, as the views list it. */
export const guestFs: FileSystem = {
	async list(path, signal) {
		if (path === APPS) return listApps(guest(), signal);
		try {
			return await listFolder(guest(), path, signal);
		} catch (e) {
			// Nothing was deleted yet: an empty trash.
			if (e instanceof GuestFileError && e.code === NOT_FOUND && isTrash(path)) return [];
			throw e;
		}
	},
};

// ---- panes ----------------------------------------------------------------------

/** A folder shown somewhere, and what is being done in it. */
export interface Pane {
	readonly view: FolderView;
	readonly ui$: ReturnType<typeof createStore<{ renaming: string | null }>>;
	/** The desktop's icons: folders open in a window, and its folder is made when something goes in it. */
	readonly desktop: boolean;
	/** It can be seen now (its folder is watched only then). */
	shown(): boolean;
}

const panes = new Set<Pane>();
/** What each pane's folder looked like when it was last listed, by path. */
const stamps = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let round = 0;

const SORTS: readonly SortKey[] = ["name", "size", "mtime", "kind"];
/** The order kept for new windows (kw.files-sort: "name", or "-mtime" for descending). */
function savedSort(): Sort {
	const s = store("files-sort") ?? "", key = s.replace("-", "") as SortKey;
	return SORTS.includes(key) ? { key, desc: s.startsWith("-") } : { key: "name", desc: false };
}
export function keepSort(s: Sort): void { store("files-sort", `${s.desc ? "-" : ""}${s.key}`); }

/** A pane on `path`, kept fresh until disposePane(). `fs`: default the guest. */
export function createPane(path: string, o: { desktop?: boolean; fs?: FileSystem; shown(): boolean }): Pane {
	const view = createFolderView(o.fs ?? guestFs, o.desktop ? { path } : { path, sort: savedSort(), hidden: store("files-hidden") !== "0" });
	return { view, ui$: createStore<{ renaming: string | null }>({ renaming: null }), desktop: !!o.desktop, shown: o.shown };
}
/** Show or hide the names that start with a dot, in `pane` and in new windows (kw.files-hidden, "0": hidden; shown by default). */
export function toggleHidden(pane: Pane): void {
	const hidden = !pane.view.state$.get().hidden;
	pane.view.setHidden(hidden);
	store("files-hidden", hidden ? "1" : "0");
}
/** Start keeping it fresh; returns the end of it. */
export function watchPane(pane: Pane): () => void {
	panes.add(pane);
	timer ??= setTimeout(watch, WATCH_MS);
	return () => {
		panes.delete(pane);
		pane.view.dispose();
		if (!panes.size) { clearTimeout(timer); timer = undefined; stamps.clear(); }
	};
}

/** List every pane again (after an operation); `select` in `pane`: paths to select there. */
export async function refreshPanes(pane?: Pane, select?: readonly string[]): Promise<void> {
	if (!filesReady()) return;
	await Promise.all([...panes].map((p) => p.view.refresh(p === pane ? select : undefined)));
}

async function watch(): Promise<void> {
	try {
		if (document.hidden || !filesReady()) return;
		const live = [...panes].filter((p) => p.view.state$.get().path.startsWith("/") && p.shown());
		round++;
		if (round % DESK_ROUNDS && !live.some((p) => !p.desktop)) return;
		const paths = [...new Set(live.map((p) => p.view.state$.get().path))];
		if (!paths.length) return;
		const now = await folderStamps(guest(), paths, AbortSignal.timeout(20_000));
		for (const [i, path] of paths.entries()) {
			const before = stamps.get(path);
			stamps.set(path, now[i]!);
			if (before === now[i]) continue;
			for (const p of live) if (p.view.state$.get().path === path) void p.view.refresh();
		}
	} catch { /* the guest is busy or gone: the next round tries again */ } finally {
		timer = panes.size ? setTimeout(watch, WATCH_MS) : undefined;
	}
}

// ---- the clipboard ----------------------------------------------------------------

export const clipboard = createFileClipboard();
/** A drag of a view's files: their paths as JSON (drop.ts takes it on folders). */
export const FILES_MIME = "application/x-unkernel-files";

/** The entries an operation takes: files, not the desktop's places. */
export const files = (es: readonly FileEntry[]): FileEntry[] => es.filter((e) => !e.fixed);
