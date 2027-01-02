// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Files, without a UI: what a file manager's window and a desktop's icons
// share.
//
// - FileSystem is the seam: whatever lists and changes files (the page's is
//   the guest, files/guest.ts; a test's is in memory). Paths are absolute
//   and "/"-separated.
// - A FolderView (createFolderView()) is one place shown somewhere: its
//   entries, sorted and filtered, the selection with its anchor and cursor,
//   and the history behind Back and Forward. A window has one that
//   navigates; a desktop has one that stays on its folder.
// - A listing that arrives after the view went elsewhere is dropped. A
//   refresh keeps the selection (by name) and, when nothing changed, the
//   same entries, so a UI that polls draws nothing.
// - The clipboard (createFileClipboard()) is what Cut and Copy put aside,
//   for every view of a desktop.
import type { DesktopEntry } from "./desktopentry.ts";
import { createStore, type ReadonlyStore } from "./store.ts";

/** What an entry is, its symbolic link followed. "broken": a link to nothing. */
export type FileKind = "dir" | "file" | "broken" | "other";

/** An entry of a folder. */
export interface FileEntry {
	name: string;
	/** Absolute; also its identity. */
	path: string;
	kind: FileKind;
	/** It is a symbolic link (kind and exec are its target's). */
	link: boolean;
	/** Bytes (a link's own). */
	size: number;
	/** Modified, in ms since 1970. */
	mtime: number;
	/** Permission bits (0o755). */
	mode: number;
	owner: string;
	group: string;
	/** A regular file somebody may execute. */
	exec: boolean;
	/** The name to show, where it is not the file's (a .desktop file's Name). */
	label?: string;
	/** What a .desktop file says. */
	app?: DesktopEntry;
	/** Not a file but a place shown among them (a desktop's Home): these come first, in the order listed, and no file operation takes them. */
	fixed?: boolean;
	/** Opens it, for a fixed one. */
	open?: () => void;
}

/** Lists folders for a view. Rejects with an Error whose message is for the user. */
export interface FileSystem {
	list(path: string, signal?: AbortSignal): Promise<FileEntry[]>;
}

// ---- paths ------------------------------------------------------------------

/** `name` in the folder `dir`. */
export const joinPath = (dir: string, name: string): string => (dir.endsWith("/") ? dir + name : `${dir}/${name}`);
/** The folder a path is in ("/" for "/"). */
export const dirName = (path: string): string => path.slice(0, path.lastIndexOf("/")) || "/";
/** A path's last component ("/" for "/"). */
export const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1) || "/";

/** An absolute path without "." and "..", doubled or trailing slashes; a relative one is taken from `cwd`, ~ is `home`. */
export function resolvePath(path: string, cwd = "/", home = "/"): string {
	const full = path === "~" || path.startsWith("~/") ? home + path.slice(1) : path.startsWith("/") ? path : `${cwd}/${path}`;
	const out: string[] = [];
	for (const part of full.split("/")) {
		if (part === "" || part === ".") continue;
		if (part === "..") out.pop();
		else out.push(part);
	}
	return `/${out.join("/")}`;
}

/** `path` is `dir` or somewhere in it. */
export const isInside = (path: string, dir: string): boolean => path === dir || path.startsWith(dir.endsWith("/") ? dir : `${dir}/`);

/** Why a name cannot be a file's, or null. */
export function badName(name: string): string | null {
	if (!name.trim()) return "A name is needed";
	if (name === "." || name === "..") return `"${name}" is not a name`;
	if (/[/\0]/.test(name)) return 'A name cannot have a "/" in it';
	if (new TextEncoder().encode(name).length > 255) return "The name is too long";
	return null;
}

/** Where a name's extension starts (its length without one): ".tar.gz" is one, a dot file has none. */
export function stemEnd(name: string): number {
	const m = /\.tar\.[a-z0-9]{1,4}$/i.exec(name);
	if (m && m.index > 0) return m.index;
	const dot = name.lastIndexOf(".");
	return dot > 0 ? dot : name.length;
}

// ---- order --------------------------------------------------------------------

export type SortKey = "name" | "size" | "mtime" | "kind";
export interface Sort { key: SortKey; desc: boolean }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const shown = (e: FileEntry): string => e.label ?? e.name;
const byName = (a: FileEntry, b: FileEntry): number => collator.compare(shown(a), shown(b)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const extension = (e: FileEntry): string => e.name.slice(stemEnd(e.name)).toLowerCase();

/** The entries in order: folders first, whichever way the rest goes. */
export function sortEntries(entries: readonly FileEntry[], sort: Sort): FileEntry[] {
	const sign = sort.desc ? -1 : 1;
	return [...entries].sort((a, b) => {
		// (A stable sort: fixed ones keep their order.)
		if (a.fixed || b.fixed) return Number(!!b.fixed) - Number(!!a.fixed);
		const dirs = Number(b.kind === "dir") - Number(a.kind === "dir");
		if (dirs) return dirs;
		let c = 0;
		if (sort.key === "size") c = a.kind === "dir" ? 0 : a.size - b.size;
		else if (sort.key === "mtime") c = a.mtime - b.mtime;
		else if (sort.key === "kind") c = collator.compare(extension(a), extension(b));
		else return sign * byName(a, b);
		return sign * c || byName(a, b);
	});
}

// ---- a view -------------------------------------------------------------------

export interface FolderState {
	path: string;
	/** As listed, unsorted. */
	all: readonly FileEntry[];
	/** What shows: sorted, without what `hidden` and `filter` leave out. */
	entries: readonly FileEntry[];
	/** The first listing of this path is under way. */
	loading: boolean;
	/** Why the path could not be listed, or null. */
	error: string | null;
	/** Selected paths. */
	selected: ReadonlySet<string>;
	/** The entry the keyboard is on (a path), or null. */
	cursor: string | null;
	sort: Sort;
	/** Dot files show. */
	hidden: boolean;
	/** Only names with this in them show ("" for all). */
	filter: string;
	canBack: boolean;
	canForward: boolean;
}

/** How a pick changes the selection: alone, added or taken out (Ctrl), or everything from the anchor (Shift). */
export type SelectMode = "only" | "toggle" | "range";

export interface FolderViewOptions {
	path: string;
	sort?: Sort;
	hidden?: boolean;
}

export interface FolderView {
	readonly state$: ReadonlyStore<FolderState>;
	/** Show another folder; `select`: paths to select once it is listed. */
	go(path: string, select?: readonly string[]): Promise<void>;
	back(): Promise<void>;
	forward(): Promise<void>;
	/** The folder this one is in, with this one selected. */
	up(): Promise<void>;
	/** List again; `select`: paths to select once listed. */
	refresh(select?: readonly string[]): Promise<void>;
	setSort(sort: Sort): void;
	setHidden(hidden: boolean): void;
	setFilter(filter: string): void;
	/** Pick one entry. */
	select(path: string, mode?: SelectMode): void;
	/** Select exactly these. */
	selectPaths(paths: Iterable<string>): void;
	selectAll(): void;
	clear(): void;
	/** Move the cursor by `by` entries (Infinity: to the end), selecting it, or with `extend` up to it. */
	step(by: number, extend?: boolean): void;
	/** Move the cursor to the next entry whose shown name starts with `text`; false without one. */
	typeAhead(text: string): boolean;
	/** The selected entries, in the order shown. */
	selection(): FileEntry[];
	/** Stop the listing under way. */
	dispose(): void;
}

const same = (a: FileEntry, b: FileEntry): boolean =>
	a.path === b.path && a.kind === b.kind && a.link === b.link && a.size === b.size && a.mtime === b.mtime && a.mode === b.mode &&
	a.owner === b.owner && a.group === b.group && a.exec === b.exec && a.label === b.label;
const sameList = (a: readonly FileEntry[], b: readonly FileEntry[]): boolean => a.length === b.length && a.every((e, i) => same(e, b[i]!));

/** A view of one place in `fs`. It lists nothing before the first go() or refresh(). */
export function createFolderView(fs: FileSystem, options: FolderViewOptions): FolderView {
	const $ = createStore<FolderState>({
		path: options.path, all: [], entries: [], loading: true, error: null, selected: new Set(), cursor: null,
		sort: options.sort ?? { key: "name", desc: false }, hidden: options.hidden ?? false, filter: "", canBack: false, canForward: false,
	});
	const history = [options.path];
	let at = 0;
	let anchor: string | null = null;
	let listing: AbortController | null = null;

	function visible(s: Pick<FolderState, "all" | "sort" | "hidden" | "filter">): FileEntry[] {
		const q = s.filter.trim().toLowerCase();
		return sortEntries(s.all.filter((e) => (s.hidden || !e.name.startsWith(".")) && (!q || shown(e).toLowerCase().includes(q) || e.name.toLowerCase().includes(q))), s.sort);
	}
	/** Apply `patch`, show what it lets show, and drop what no longer does from the selection. */
	function arrange(patch: Partial<FolderState>, select?: readonly string[]): void {
		const next = { ...$.get(), ...patch };
		const entries = visible(next), paths = new Set(entries.map((e) => e.path));
		const selected = new Set([...(select ?? next.selected)].filter((p) => paths.has(p)));
		const keep = select ? [...selected][0] ?? null : next.cursor;
		const cursor = keep !== null && paths.has(keep) ? keep : null;
		if (select || (anchor !== null && !paths.has(anchor))) anchor = cursor;
		$.set({ ...patch, entries, selected, cursor });
	}

	async function load(path: string, select?: readonly string[]): Promise<void> {
		listing?.abort();
		const mine = (listing = new AbortController());
		try {
			const all = await fs.list(path, mine.signal);
			if (listing !== mine) return;
			const s = $.get();
			if (!select && !s.loading && s.error === null && sameList(s.all, all)) return;
			arrange({ all, loading: false, error: null }, select);
		} catch (e) {
			if (listing !== mine || mine.signal.aborted) return;
			arrange({ all: [], loading: false, error: (e as Error)?.message ?? String(e) });
		} finally {
			if (listing === mine) listing = null;
		}
	}
	/** Show history[at]. */
	function show(select?: readonly string[]): Promise<void> {
		anchor = null;
		$.set({
			path: history[at]!, all: [], entries: [], loading: true, error: null, selected: new Set(), cursor: null, filter: "",
			canBack: at > 0, canForward: at < history.length - 1,
		});
		return load(history[at]!, select);
	}
	const turn = (by: number): Promise<void> => {
		const to = at + by;
		if (to < 0 || to >= history.length) return Promise.resolve();
		const from = $.get().path;
		at = to;
		return show([from]);
	};
	const go = (path: string, select?: readonly string[]): Promise<void> => {
		if (path === $.get().path) return load(path, select);
		history.splice(at + 1, Infinity, path);
		at = history.length - 1;
		return show(select);
	};
	/** The entries from the anchor to index `to`, as paths. */
	const range = (to: number): Set<string> => {
		const { entries } = $.get();
		const from = Math.max(0, entries.findIndex((e) => e.path === anchor));
		return new Set(entries.slice(Math.min(from, to), Math.max(from, to) + 1).map((e) => e.path));
	};

	function select(path: string, mode: SelectMode = "only"): void {
		const { entries, selected } = $.get();
		const i = entries.findIndex((e) => e.path === path);
		if (i < 0) return;
		if (mode === "range") { $.set({ selected: range(i), cursor: path }); return; }
		anchor = path;
		if (mode === "only") { $.set({ selected: new Set([path]), cursor: path }); return; }
		const next = new Set(selected);
		if (!next.delete(path)) next.add(path);
		$.set({ selected: next, cursor: path });
	}

	return {
		state$: $, go, select,
		back: () => turn(-1),
		forward: () => turn(1),
		up() {
			const { path } = $.get();
			return path === "/" ? Promise.resolve() : go(dirName(path), [path]);
		},
		refresh: (sel) => load($.get().path, sel),
		setSort: (sort) => arrange({ sort }),
		setHidden: (hidden) => arrange({ hidden }),
		setFilter: (filter) => arrange({ filter }),
		selectPaths(paths) {
			const want = new Set(paths);
			$.set({ selected: new Set($.get().entries.filter((e) => want.has(e.path)).map((e) => e.path)) });
		},
		selectAll: () => $.set((s) => ({ selected: new Set(s.entries.map((e) => e.path)) })),
		clear() {
			anchor = null;
			if ($.get().selected.size || $.get().cursor !== null) $.set({ selected: new Set(), cursor: null });
		},
		step(by, extend = false) {
			const { entries, cursor } = $.get();
			if (!entries.length) return;
			const i = entries.findIndex((e) => e.path === cursor);
			const to = i < 0 ? (by < 0 ? entries.length - 1 : 0) : Math.max(0, Math.min(entries.length - 1, i + by));
			select(entries[to]!.path, extend && i >= 0 ? "range" : "only");
		},
		typeAhead(text) {
			const { entries, cursor } = $.get(), q = text.toLowerCase();
			if (!q) return false;
			// One letter goes on to the next match; more of them keep the one they already match.
			const i = entries.findIndex((e) => e.path === cursor), from = text.length > 1 ? Math.max(0, i) : i + 1;
			for (let n = 0; n < entries.length; n++) {
				const e = entries[(from + n) % entries.length]!;
				if (shown(e).toLowerCase().startsWith(q)) { select(e.path); return true; }
			}
			return false;
		},
		selection() {
			const { entries, selected } = $.get();
			return entries.filter((e) => selected.has(e.path));
		},
		dispose() { listing?.abort(); listing = null; },
	};
}

// ---- the clipboard ------------------------------------------------------------

export interface FileClip { op: "copy" | "cut" | null; paths: readonly string[] }
export interface FileClipboard {
	readonly state$: ReadonlyStore<FileClip>;
	copy(paths: readonly string[]): void;
	cut(paths: readonly string[]): void;
	clear(): void;
}

/** What Cut and Copy put aside. */
export function createFileClipboard(): FileClipboard {
	const $ = createStore<FileClip>({ op: null, paths: [] });
	return {
		state$: $,
		copy: (paths) => $.set({ op: paths.length ? "copy" : null, paths: [...paths] }),
		cut: (paths) => $.set({ op: paths.length ? "cut" : null, paths: [...paths] }),
		clear: () => $.set({ op: null, paths: [] }),
	};
}
