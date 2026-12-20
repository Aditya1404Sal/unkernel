// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Each Android version's one saved phone (savedPhone), in its own OPFS folder (VERSIONS' savedDir: a sibling of
// wasmdroid-store.ts's folders, so Delete download never touches it), holding saves of its own data disk only. Two slots,
// a/ and b/, each holding a save's files and its manifest.json; the pointer file `current` (text a or b) names the
// slot that is the save and is written last. A new save goes into the other slot, so until its commit the old one is
// whole, and a tab that closes in the middle leaves the old save. A pointer whose save this page cannot read (another
// format, a newer release's rules, damage) is a save all the same: read() says so (Unreadable), and nothing replaces it
// without the replace question. A tab reads and writes saved phones one task at a time (withLock). phoneSlotIn keeps the
// same slots in a folder of any parent (saved-phones.ts: each phone's own folder).

import { checkSaveManifest, diskMismatch, type SaveManifest } from "./android-manifest.ts";
import { isPlainName } from "./android-manifest.ts";
import { ANDROID_VERSIONS, VERSIONS, lockOf, type AndroidVersion } from "./android-versions.ts";
import { releaseName } from "./releases.ts";
import { opfsBlocker } from "../../js/web/opfs.ts";

const CURRENT = "current";
const MANIFEST = "manifest.json";

export type Slot = "a" | "b";
type ListableDir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };

const isNotFound = (e: unknown) => (e as Error)?.name === "NotFoundError";

/** This browser keeps no files for the page (a private window, storage turned off): no saved phone can be kept. */
export class NoStore extends Error {
	constructor(why: string) {
		super(`this browser keeps no files for a saved phone (${why})`);
		this.name = "NoStore";
	}
}

/** `root`, else the OPFS root; NoStore where this browser keeps no files. */
export async function opfsRoot(root?: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle> {
	if (root) return root;
	const blocked = opfsBlocker();
	if (blocked) throw new NoStore(blocked);
	try {
		return await navigator.storage.getDirectory();
	} catch (e) {
		throw new NoStore((e as Error)?.message ?? String(e));
	}
}

/** A saved phone's folder: `dir` in the folder `parent` gives (from a method's `root`, which it may ignore). */
interface Place { dir: string; parent: (root?: FileSystemDirectoryHandle) => Promise<FileSystemDirectoryHandle> }

/** Place `p`'s folder, made where `create`. */
async function top(p: Place, root?: FileSystemDirectoryHandle, create = true): Promise<FileSystemDirectoryHandle> {
	return (await p.parent(root)).getDirectoryHandle(p.dir, { create });
}

/** `m` checked as a saved phone's manifest (checkSaveManifest) of version `v`'s data disk; throws NotRestored. */
function checkedFor(m: unknown, v: AndroidVersion): SaveManifest {
	const checked = checkSaveManifest(m);
	const other = diskMismatch(checked, v);
	if (other) throw other;
	return checked;
}

/** File `name` of `dir` as text; null where it is missing. */
export async function readText(dir: FileSystemDirectoryHandle, name: string): Promise<string | null> {
	try {
		return await (await (await dir.getFileHandle(name)).getFile()).text();
	} catch (e) {
		if (isNotFound(e)) return null;
		throw e;
	}
}

/** File `name` of `dir` written whole (createWritable: the old content stays until the close). */
export async function writeWhole(dir: FileSystemDirectoryHandle, name: string, data: Uint8Array | Blob | string): Promise<void> {
	const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
	try {
		await out.write(data as Blob);
		await out.close();
	} catch (e) {
		await out.abort(e).catch(() => {});
		throw e;
	}
}

async function emptied(dir: FileSystemDirectoryHandle): Promise<void> {
	const names: string[] = [];
	for await (const n of (dir as ListableDir).keys()) names.push(n);
	for (const n of names) await dir.removeEntry(n, { recursive: true }).catch((e) => { if (!isNotFound(e)) throw e; });
}

const filesOf = (m: SaveManifest) => [m.head, ...m.pieces, m.data];

/** Every file `m` names is in `slot` with the size `m` says. */
async function whole(slot: FileSystemDirectoryHandle, m: SaveManifest): Promise<boolean> {
	for (const f of filesOf(m)) {
		try {
			if ((await (await slot.getFileHandle(f.file)).getFile()).size !== f.size) return false;
		} catch {
			return false;
		}
	}
	return true;
}

/** The browser's saved phone: its manifest and the slot that holds it. */
export interface Saved { manifest: SaveManifest; slot: Slot }

/**
 * A saved phone this page cannot read (`why`): a manifest of another format or one its rules refuse (a newer release's
 * save, a damaged one), a pointer, manifest or file that cannot be read. What could be read of its manifest comes with
 * it: the release it names (releaseName), when it was made and its size.
 */
export interface Unreadable { unreadable: string; release?: string; made?: string; bytes?: number }

/** Whether a read (PhoneSlot.read) found a saved phone this page reads. */
export const isSaved = (x: Saved | Unreadable | null | "other-tab"): x is Saved => typeof x === "object" && x !== null && "manifest" in x;
/** Whether a read (PhoneSlot.read) found a saved phone this page cannot read. */
export const isUnreadable = (x: Saved | Unreadable | null | "other-tab"): x is Unreadable => typeof x === "object" && x !== null && "unreadable" in x;

/** What can be read of manifest `m` that this page refuses: its release (as the page shows it), time and size. */
function factsOf(m: unknown): Omit<Unreadable, "unreadable"> {
	if (typeof m !== "object" || m === null) return {};
	const o = m as Record<string, unknown>;
	return {
		...(typeof o.release === "string" ? { release: releaseName(o.release) } : {}),
		...(typeof o.made === "string" && !Number.isNaN(Date.parse(o.made)) ? { made: o.made } : {}),
		...(Number.isSafeInteger(o.bytes) && (o.bytes as number) >= 0 ? { bytes: o.bytes as number } : {}),
	};
}

/**
 * Version `v`'s saved phone, in folder `p`: null when there is none (no pointer, or a browser that keeps no files),
 * Unreadable when the pointer names a save this page cannot read (its slot's manifest refused, another version's data
 * disk too, or a file it names missing or of another size; the other slot is never tried: it may be half written), else the save.
 */
async function readIn(p: Place, v: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<Saved | Unreadable | null> {
	let dir: FileSystemDirectoryHandle;
	try {
		// A read makes no folder: another version's is only looked at (otherSaves).
		dir = await top(p, root, false);
	} catch {
		return null;
	}
	let facts: Omit<Unreadable, "unreadable"> = {};
	try {
		const pointer = await readText(dir, CURRENT);
		if (pointer === null) return null;
		const slot = pointer.trim();
		if (slot !== "a" && slot !== "b") return { unreadable: "its pointer names no slot" };
		const s = await dir.getDirectoryHandle(slot);
		const text = await readText(s, MANIFEST);
		if (text === null) return { unreadable: "its manifest is missing" };
		const json: unknown = JSON.parse(text);
		facts = factsOf(json);
		const manifest = checkedFor(json, v);
		return (await whole(s, manifest)) ? { manifest, slot } : { unreadable: "a file its manifest names is missing or of another size", ...facts };
	} catch (e) {
		return { unreadable: String((e as Error)?.message ?? e).split("\n")[0]!, ...facts };
	}
}

/** A save being written: its files put, then the manifest committed (the save complete), or abort() (nothing kept). */
export interface SaveWriter { put(name: string, bytes: Uint8Array | Blob): Promise<void>; commit(m: SaveManifest): Promise<void>; abort(): Promise<void> }

/** Starts a save in folder `p`'s slot `current` does not name, after emptying it; commit() makes it the save (of version `v`'s disk), abort() empties it. */
async function beginIn(p: Place, v: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<SaveWriter> {
	const dir = await top(p, root);
	const was = (await readText(dir, CURRENT))?.trim();
	const slot: Slot = was === "a" ? "b" : "a";
	const old: Slot = slot === "a" ? "b" : "a";
	const into = await dir.getDirectoryHandle(slot, { create: true });
	await emptied(into);
	return {
		async put(name, bytes) {
			if (!isPlainName(name) || name.includes("/") || name === MANIFEST) throw new Error(`${JSON.stringify(name)} is not a file name a saved phone may have`);
			await writeWhole(into, name, bytes);
		},
		async commit(m) {
			const checked = checkedFor(m, v);
			if (!(await whole(into, checked))) throw new Error("the save is incomplete: a file its manifest names is missing or of another size");
			await writeWhole(into, MANIFEST, JSON.stringify(checked));
			await writeWhole(dir, CURRENT, slot);
			await emptied(await dir.getDirectoryHandle(old, { create: true })).catch(() => {});
		},
		async abort() {
			await emptied(into);
		},
	};
}

/** Removes folder `p` (a saved phone: both slots and the pointer); nothing when there is none. */
async function removeDir(p: Place, root?: FileSystemDirectoryHandle): Promise<void> {
	let base: FileSystemDirectoryHandle;
	try {
		base = await p.parent(root);
	} catch (e) {
		if (e instanceof NoStore || isNotFound(e)) return;
		throw e;
	}
	try {
		await base.removeEntry(p.dir, { recursive: true });
	} catch (e) {
		if (!isNotFound(e)) throw e;
	}
}

/** Whether a save of phone `phoneId` asks first: the browser's saved phone (`saved`) is another phone's (one phone re-saves without a question). */
export const replaceNeeded = (saved: Pick<SaveManifest, "phoneId"> | null, phoneId: string): boolean => !!saved && saved.phoneId !== phoneId;

/** Whether the browser has room for `bytes` and 10 % more; free is quota minus usage (0 where the estimate fails). */
export async function roomFor(bytes: number, est: () => Promise<StorageEstimate> = () => navigator.storage.estimate()): Promise<{ ok: boolean; free: number }> {
	try {
		const { quota, usage } = await est();
		if (typeof quota !== "number") return { ok: false, free: 0 };
		const free = Math.max(0, quota - (usage ?? 0));
		return { ok: free >= bytes * 1.1, free };
	} catch {
		return { ok: false, free: 0 };
	}
}

/** The tab's saved-phone tasks (withLock), one after another: the last one's end. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `fn` once this tab's saved-phone tasks before it have settled (one at a time per tab: a save never writes beside a
 * loaded file's writes), while this tab holds one-tab lock `lock` (android.ts oneTab()): at once when `holds()` says it
 * does (Web Locks are not re-entrant), else under the same lock taken with ifAvailable. "other-tab" when another tab has
 * it. `fn` must not call withLock itself (it would wait for its own end).
 */
function withLockOf<T>(lock: string, fn: () => Promise<T>, holds: () => boolean): Promise<T | "other-tab"> {
	const run = (): Promise<T | "other-tab"> => {
		if (holds() || !navigator.locks) return fn();
		return navigator.locks.request(lock, { ifAvailable: true }, (l) => (l ? fn() : "other-tab"));
	};
	const task = queue.then(run, run);
	queue = task.catch(() => {});
	return task;
}

/**
 * An Android version's saved phone: its OPFS folder (`dir`) and one-tab lock (`lock`, lockOf), with the save's read, a
 * new save (begin), a file of the save, its removal and a task under the lock. Methods need no `this`.
 */
export interface PhoneSlot {
	readonly dir: string;
	readonly lock: string;
	read(root?: FileSystemDirectoryHandle): Promise<Saved | Unreadable | null>;
	begin(root?: FileSystemDirectoryHandle): Promise<SaveWriter>;
	file(slot: Slot, name: string, root?: FileSystemDirectoryHandle): Promise<File>;
	remove(root?: FileSystemDirectoryHandle): Promise<void>;
	withLock<T>(fn: () => Promise<T>, holds: () => boolean): Promise<T | "other-tab">;
}

/** The saved phone in folder `p` of version `v`, under lock `lock`. */
function slotAt(p: Place, v: AndroidVersion, lock: string): PhoneSlot {
	return {
		dir: p.dir, lock,
		read: (root) => readIn(p, v, root),
		begin: (root) => beginIn(p, v, root),
		file: async (slot, name, root) => (await (await (await top(p, root)).getDirectoryHandle(slot)).getFileHandle(name)).getFile(),
		remove: (root) => removeDir(p, root),
		withLock: (fn, holds) => withLockOf(lock, fn, holds),
	};
}

/** Version `v`'s saved phone: 17's is the folder and lock of every save before versions (wasmdroid-saved, kwdisk:android). */
export function savedPhone(v: AndroidVersion): PhoneSlot {
	return slotAt({ dir: VERSIONS[v].savedDir, parent: opfsRoot }, v, lockOf(v));
}

/** savedPhone's slots a/b and `current`, in folder `dir` of `parent`; its methods ignore their `root` (the parent given wins). */
export function phoneSlotIn(o: { dir: string; parent: () => Promise<FileSystemDirectoryHandle>; v: AndroidVersion; lock: string }): PhoneSlot {
	return slotAt({ dir: o.dir, parent: () => o.parent() }, o.v, o.lock);
}

/** Whether a version other than `v` has a saved phone in this browser, one this page reads or not. */
export async function otherSaves(v: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<boolean> {
	for (const o of ANDROID_VERSIONS) if (o !== v && (await savedPhone(o).read(root)) !== null) return true;
	return false;
}

/**
 * The versions of `among` but `v` whose saved phone this browser keeps, ascending: one this page reads or not (as
 * otherSaves), or with `readable` only one that reads whole (a version's page can continue it).
 */
export async function savesOf(v: AndroidVersion, among: readonly AndroidVersion[], o: { readable?: boolean; root?: FileSystemDirectoryHandle } = {}): Promise<AndroidVersion[]> {
	const out: AndroidVersion[] = [];
	for (const x of ANDROID_VERSIONS) {
		if (x === v || !among.includes(x)) continue;
		const r = await savedPhone(x).read(o.root);
		if (r !== null && (!o.readable || isSaved(r))) out.push(x);
	}
	return out;
}

/** Settles once every saved-phone task this tab has started (withLock) has settled: the lock may go after it. */
export async function savedIdle(): Promise<void> {
	for (let q = queue; ; q = queue) {
		await q;
		if (q === queue) return;
	}
}
