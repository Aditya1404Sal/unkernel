// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// What a file view does to the guest's files, from its menus, its keys and
// drags (components/files/, drop.ts): each asks where it must, runs the
// guest's script (files/guest.ts), lists the views again and says in a toast
// what failed. What only root may do is offered as root, after a question
// (the guest's user has sudo anyway: sudo.ts), for the files that were
// refused.
import { archiveStem, badName, baseName, dirName, joinPath, type FileEntry } from "../core/index.ts";
import { uploadFiles } from "../drop.ts";
import { plural } from "../format.ts";
import { KW } from "../kw.ts";
import { createStore } from "../store.ts";
import { saveToHost } from "../wayland/copyout.ts";
import {
	changeMode, compressFiles, deleteFiles, emptyTrash as emptyTrashDir, ensureFolder, extractArchive, GuestFileError, isDenied, makeFile, renameFile, restoreFiles, transfer,
	trashFiles, type ItemResult,
} from "./guest.ts";
import { APPS, clipboard, files, guest, isTrash, loadPlaces, places$, refreshPanes, type Pane } from "./service.ts";

/** What is under way ("Copying 3 items"), newest last: the windows' status lines show it. */
export const busy$ = createStore<{ jobs: readonly string[] }>({ jobs: [] });

const say = (msg: string): void => { KW.ui?.toast(msg, { ms: 6000 }); };
const names = (paths: readonly string[]): string => (paths.length === 1 ? `"${baseName(paths[0]!)}"` : plural(paths.length, "item"));
const why = (e: unknown): string => (e as Error)?.message ?? String(e);

async function working<T>(job: string, f: () => Promise<T>): Promise<T> {
	// A job by identity: two alike are two.
	const mine = new String(job) as string;
	busy$.set((s) => ({ jobs: [...s.jobs, mine] }));
	try { return await f(); } finally { busy$.set((s) => ({ jobs: s.jobs.filter((j) => j !== mine) })); }
}

const askRoot = (what: string): Promise<boolean> =>
	KW.ui!.ask({ title: "Do it as root?", msg: `You do not have permission to ${what}. Root does.`, ok: "As root", icon: "caution" });

/** Run `op` on `srcs`; what was refused for want of permission again as root if the user says so. Resolves the new paths. */
async function onItems(what: string, job: string, srcs: readonly string[], op: (srcs: readonly string[], root: boolean) => Promise<ItemResult[]>): Promise<string[]> {
	let done: ItemResult[];
	try {
		done = await working(job, () => op(srcs, false));
		const denied = done.filter((r) => r.error && isDenied(r.error)).map((r) => r.src);
		if (denied.length) {
			// Declined, they stay as they are, and the user knows.
			const again = await askRoot(`${what} ${names(denied)}`) ? await working(job, () => op(denied, true)) : [];
			done = [...done.filter((r) => !denied.includes(r.src)), ...again];
		}
	} catch (e) {
		say(`Could not ${what} ${names(srcs)}: ${why(e)}`);
		return [];
	}
	const failed = done.filter((r) => r.error);
	if (failed.length) say(`Could not ${what} ${names(failed.map((r) => r.src))}: ${failed[0]!.error}`);
	return done.flatMap((r) => r.path ?? []);
}

/** Run `op`, again as root if it is refused and the user says so; undefined when it failed (the user was told). */
async function one<T>(what: string, job: string, op: (root: boolean) => Promise<T>): Promise<T | undefined> {
	try {
		try {
			return await working(job, () => op(false));
		} catch (e) {
			if (!(e instanceof GuestFileError) || !isDenied(e.message)) throw e;
			if (!await askRoot(what)) return undefined;
			return await working(job, () => op(true));
		}
	} catch (e) {
		say(`Could not ${what}: ${why(e)}`);
		return undefined;
	}
}

/** New files can go in this folder: not in the applications' list or the trash. */
export const writable = (dir: string): boolean => dir !== APPS && !isTrash(dir);

/** The desktop's folder is made when something first goes in it (a fresh guest has none). */
async function ready(dir: string): Promise<void> {
	if (dir === places$.get().places?.desktop) await ensureFolder(guest(), dir);
}

// ---- making and naming -------------------------------------------------------------

/** A new folder or empty file in the pane's folder, its name being edited. */
export async function makeNew(pane: Pane, kind: "folder" | "file"): Promise<void> {
	const dir = pane.view.state$.get().path;
	if (!writable(dir)) return;
	const path = await one(`make a ${kind} in ${dir}`, `Making a ${kind}`, async (root) => {
		await ready(dir);
		return makeFile(guest(), kind, dir, kind === "folder" ? "New Folder" : "New File.txt", { root });
	});
	if (path === undefined) return;
	await refreshPanes(pane, [path]);
	if (pane.view.state$.get().selected.has(path)) pane.ui$.set({ renaming: path });
}

/** Edit the name of the one selected file. */
export function startRename(pane: Pane): void {
	const [e, more] = files(pane.view.selection());
	if (e && !more && writable(dirName(e.path)) && pane.view.state$.get().path !== APPS) pane.ui$.set({ renaming: e.path });
}

/** The edited name: renames the file, or keeps it (empty, unchanged, or refused with why). */
export async function finishRename(pane: Pane, e: FileEntry, name: string | null): Promise<void> {
	if (pane.ui$.get().renaming !== e.path) return;
	pane.ui$.set({ renaming: null });
	if (name === null || name === e.name || !name.trim()) return;
	const bad = badName(name);
	if (bad) { say(bad); return; }
	const to = joinPath(dirName(e.path), name);
	const ok = await one(`rename "${e.name}"`, "Renaming", async (root) => { await renameFile(guest(), e.path, to, { root }); return true; });
	await refreshPanes(pane, ok ? [to] : undefined);
}

// ---- moving -----------------------------------------------------------------------

/** What a name that is taken does to a copy or a move; null: nothing is done. */
export type Conflict = "keep" | "replace" | null;
/** The question about it, while it is open (components/files/Dialogs.tsx). */
export const conflict$ = createStore<{ ask: { names: string[]; dir: string; answer(c: Conflict): void } | null }>({ ask: null });

/** Copy, move or link files into `dir`; resolves the new paths. */
export async function put(op: "copy" | "move" | "link", srcs: readonly string[], dir: string): Promise<string[]> {
	const verb = op === "copy" ? "Copying" : op === "move" ? "Moving" : "Linking";
	try {
		const { trash } = await loadPlaces();
		if (isTrash(dir)) return await toTrash(srcs);
		if (!writable(dir) || !srcs.length) return [];
		await ready(dir);
		const taken = srcs.filter((s) => dirName(s) !== dir).map(baseName);
		const there = taken.length && op !== "link" ? await existing(dir, taken) : [];
		let replace = false;
		if (there.length) {
			const c = await new Promise<Conflict>((answer) => conflict$.set({ ask: { names: there, dir, answer } }));
			conflict$.set({ ask: null });
			if (c === null) return [];
			replace = c === "replace";
		}
		const out = await onItems(op, `${verb} ${names(srcs)}`, srcs, (s, root) => transfer(guest(), op, s, dir, { root, replace, trash }));
		await refreshPanes();
		return out;
	} catch (e) {
		say(`Could not ${op} ${names(srcs)}: ${why(e)}`);
		return [];
	}
}
/** The names of `list` that are in `dir`. */
async function existing(dir: string, list: readonly string[]): Promise<string[]> {
	const r = await guest().exec("/bin/sh", ["-c", 'd=${1%/}; shift; for n; do [ -e "$d/$n" ] || [ -L "$d/$n" ] && printf "%s\\0" "$n"; done; :', "sh", dir, ...list]);
	return r.stdout.split("\0").filter(Boolean);
}

export function copySelection(pane: Pane, op: "copy" | "cut"): void {
	const paths = files(pane.view.selection()).map((e) => e.path);
	if (!paths.length) return;
	// The applications' files are the system's: only copies leave.
	if (op === "cut" && pane.view.state$.get().path !== APPS) clipboard.cut(paths);
	else clipboard.copy(paths);
}
export async function paste(pane: Pane): Promise<void> {
	const { op, paths } = clipboard.state$.get(), dir = pane.view.state$.get().path;
	if (!op || !writable(dir)) return;
	const out = await put(op === "cut" ? "move" : "copy", paths, dir);
	if (op === "cut" && out.length && clipboard.state$.get().paths === paths) clipboard.clear();
	if (out.length) await refreshPanes(pane, out);
}

/** To the desktop: an app's launcher as a copy, anything else as a link. */
export async function toDesktop(es: readonly FileEntry[]): Promise<void> {
	const { desktop } = await loadPlaces();
	const apps = es.filter((e) => e.app).map((e) => e.path), rest = es.filter((e) => !e.app).map((e) => e.path);
	const out = [...(apps.length ? await put("copy", apps, desktop) : []), ...(rest.length ? await put("link", rest, desktop) : [])];
	if (out.length) KW.ui?.toast(`${out.length === 1 ? baseName(out[0]!).replace(/\.desktop$/, "") : plural(out.length, "item")} added to the desktop`);
}

// ---- the trash --------------------------------------------------------------------

async function toTrash(srcs: readonly string[]): Promise<string[]> {
	const { trash } = await loadPlaces();
	const out = await onItems("move to the trash", `Moving ${names(srcs)} to the trash`, srcs, (s, root) => trashFiles(guest(), s, trash, { root }));
	await refreshPanes();
	if (out.length) {
		KW.ui?.toast(`${srcs.length === 1 ? names(srcs) : plural(out.length, "item")} moved to the trash`, { action: "Undo", run: () => void restore(out), ms: 6000 });
	}
	return out;
}

/** Delete: the selection into the trash; in the trash, or with `forever`, for good after a question. */
export async function remove(pane: Pane, forever = false): Promise<void> {
	const { path } = pane.view.state$.get(), paths = files(pane.view.selection()).map((e) => e.path);
	if (!paths.length || path === APPS) return;
	try {
		if (!forever && !isTrash(path)) { await toTrash(paths); return; }
		if (!await KW.ui!.ask({ title: `Delete ${names(paths)}?`, msg: "This cannot be undone.", ok: "Delete", danger: true })) return;
		const { trash } = await loadPlaces();
		await onItems("delete", `Deleting ${names(paths)}`, paths, (s, root) => deleteFiles(guest(), s, trash, { root }));
		await refreshPanes();
	} catch (e) { say(`Could not delete ${names(paths)}: ${why(e)}`); }
}

/** Put files of the trash back where they were. */
export async function restore(paths: readonly string[]): Promise<void> {
	try {
		const { trash } = await loadPlaces();
		await onItems("restore", `Restoring ${names(paths)}`, paths, (s, root) => restoreFiles(guest(), s, trash, { root }));
		await refreshPanes();
	} catch (e) { say(`Could not restore ${names(paths)}: ${why(e)}`); }
}

export async function emptyTrash(): Promise<void> {
	if (!await KW.ui!.ask({ title: "Empty the trash?", msg: "Everything in it is deleted. This cannot be undone.", ok: "Empty Trash", danger: true })) return;
	await one("empty the trash", "Emptying the trash", async (root) => emptyTrashDir(guest(), (await loadPlaces()).trash, { root }));
	await refreshPanes();
}

// ---- archives, modes ------------------------------------------------------------------

export async function extract(pane: Pane, e: FileEntry): Promise<void> {
	const stem = archiveStem(e.name);
	if (!stem) return;
	const out = await one(`extract "${e.name}"`, `Extracting "${e.name}"`, (root) => extractArchive(guest(), e.path, stem, { root }));
	if (out) await refreshPanes(pane, [out]);
}
export async function compress(pane: Pane): Promise<void> {
	const es = files(pane.view.selection()), dir = pane.view.state$.get().path;
	if (!es.length || !writable(dir)) return;
	const name = `${es.length === 1 ? es[0]!.name : baseName(dir) === "/" ? "files" : baseName(dir)}.tar.gz`;
	const out = await one(`compress ${names(es.map((e) => e.path))}`, `Compressing ${names(es.map((e) => e.path))}`, (root) => compressFiles(guest(), dir, name, es.map((e) => e.name), { root }));
	if (out) await refreshPanes(pane, [out]);
}
/** Change a file's permission bits; resolves whether it was done. */
export async function setMode(path: string, mode: number): Promise<boolean> {
	const ok = await one(`change the permissions of "${baseName(path)}"`, "Changing permissions", async (root) => { await changeMode(guest(), path, mode, { root }); return true; });
	await refreshPanes();
	return !!ok;
}

// ---- the host -------------------------------------------------------------------------

/** Save files of the guest through the browser (a folder or several: one .tar.gz). */
export function download(paths: readonly string[]): void {
	try { if (paths.length) void saveToHost(guest(), [...paths]); } catch (e) { say(why(e)); }
}
/** Put files of the host into `dir`. */
export async function upload(list: readonly File[], dir: string): Promise<void> {
	if (!writable(dir) || !list.length) return;
	try { await ready(dir); } catch (e) { say(why(e)); return; }
	if ((await uploadFiles(list, dir)).length) await refreshPanes();
}
/** Ask the browser for files of the host, and put them into `dir`. */
export function pickUpload(dir: string): void {
	const input = document.createElement("input");
	input.type = "file";
	input.multiple = true;
	input.onchange = () => void upload([...(input.files ?? [])], dir);
	input.click();
}
