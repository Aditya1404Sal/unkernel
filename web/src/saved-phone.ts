// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The one saved phone, in the browser's OPFS folder "wasmdroid-saved" (a sibling of wasmdroid-store.ts's "wasmdroid",
// so Delete download never touches it). Two slots, a/ and b/, each holding a save's files and its manifest.json; the
// pointer file `current` (text a or b) names the slot that is the save and is written last. A new save goes into the
// other slot, so until its commit the old one is whole, and a tab that closes in the middle leaves the old save.

import { checkSaveManifest, type SaveManifest } from "./android-manifest.ts";
import { isPlainName } from "./android-manifest.ts";
import { opfsBlocker } from "../../js/web/opfs.ts";

const DIR = "wasmdroid-saved";
const CURRENT = "current";
const MANIFEST = "manifest.json";
export const PHONE_LOCK = "kwdisk:android";

type Slot = "a" | "b";
type ListableDir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };

const isNotFound = (e: unknown) => (e as Error)?.name === "NotFoundError";

async function top(root?: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle> {
	if (!root && opfsBlocker()) throw new Error("this browser keeps no files for a saved phone");
	return (root ?? await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
}

async function readText(dir: FileSystemDirectoryHandle, name: string): Promise<string | null> {
	try {
		return await (await (await dir.getFileHandle(name)).getFile()).text();
	} catch (e) {
		if (isNotFound(e)) return null;
		throw e;
	}
}

async function write(dir: FileSystemDirectoryHandle, name: string, data: Uint8Array | Blob | string): Promise<void> {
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

/** The saved phone, or null: no save, an unreadable `current` or manifest, or a slot missing a file (the other slot is never tried: it may be half written). */
export async function readSaved(root?: FileSystemDirectoryHandle): Promise<{ manifest: SaveManifest; slot: Slot } | null> {
	try {
		const dir = await top(root);
		const slot = (await readText(dir, CURRENT))?.trim();
		if (slot !== "a" && slot !== "b") return null;
		const s = await dir.getDirectoryHandle(slot);
		const text = await readText(s, MANIFEST);
		if (text === null) return null;
		const manifest = checkSaveManifest(JSON.parse(text));
		return (await whole(s, manifest)) ? { manifest, slot } : null;
	} catch {
		return null;
	}
}

/** A save being written: its files put, then the manifest committed (the save complete), or abort() (nothing kept). */
export interface SaveWriter { put(name: string, bytes: Uint8Array | Blob): Promise<void>; commit(m: SaveManifest): Promise<void>; abort(): Promise<void> }

/** Starts a save in the slot `current` does not name, after emptying it; commit() makes it the save, abort() empties it. */
export async function beginSave(root?: FileSystemDirectoryHandle): Promise<SaveWriter> {
	const dir = await top(root);
	const was = (await readText(dir, CURRENT))?.trim();
	const slot: Slot = was === "a" ? "b" : "a";
	const old: Slot = slot === "a" ? "b" : "a";
	const into = await dir.getDirectoryHandle(slot, { create: true });
	await emptied(into);
	return {
		async put(name, bytes) {
			if (!isPlainName(name) || name.includes("/") || name === MANIFEST) throw new Error(`${JSON.stringify(name)} is not a file name a saved phone may have`);
			await write(into, name, bytes);
		},
		async commit(m) {
			const checked = checkSaveManifest(m);
			if (!(await whole(into, checked))) throw new Error("the save is incomplete: a file its manifest names is missing or of another size");
			await write(into, MANIFEST, JSON.stringify(checked));
			await write(dir, CURRENT, slot);
			await emptied(await dir.getDirectoryHandle(old, { create: true })).catch(() => {});
		},
		async abort() {
			await emptied(into);
		},
	};
}

/** The file `name` of the save in `slot`. */
export async function savedFile(slot: Slot, name: string, root?: FileSystemDirectoryHandle): Promise<File> {
	return (await (await (await top(root)).getDirectoryHandle(slot)).getFileHandle(name)).getFile();
}

/** Removes the saved phone, both slots and the pointer. */
export async function deleteSaved(root?: FileSystemDirectoryHandle): Promise<void> {
	if (!root && opfsBlocker()) return;
	const base = root ?? await navigator.storage.getDirectory();
	try {
		await base.removeEntry(DIR, { recursive: true });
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

/**
 * Runs `fn` while this tab holds the phone's one-tab lock (android.ts oneTab()): at once when `holds()` says it does
 * (Web Locks are not re-entrant), else under the same lock taken with ifAvailable. "other-tab" when another tab has it.
 */
export async function withSavedLock<T>(fn: () => Promise<T>, holds: () => boolean): Promise<T | "other-tab"> {
	if (holds() || !navigator.locks) return fn();
	return navigator.locks.request(PHONE_LOCK, { ifAvailable: true }, (l) => (l ? fn() : "other-tab"));
}
