// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// This browser's saved phones, several per version: each its own folder wasmdroid-phones-<v>/<id>/ (the slots and
// phone.json), data disk and lock; the pre-v11 phone (LEGACY) keeps savedDir, the version's disk and lockOf(v).

import type { Disk, SaveManifest } from "./android-manifest.ts";
export { storeOf } from "./android-manifest.ts";
import { ANDROID_VERSIONS, VERSIONS, lockOf, type AndroidVersion } from "./android-versions.ts";
import { savedLock, whileFree } from "./phone-locks.ts";
import { cleanName, madeUpName, uniqueName } from "./phone-names.ts";
import {
	NoStore, isSaved, isUnreadable, opfsRoot, phoneSlotIn, readText, savedPhone, writeWhole, type PhoneSlot, type SaveWriter, type Saved, type Unreadable,
} from "./saved-phone.ts";
import type { Variant } from "./wasmdroid-visit.ts";

/** The id of the phone saved before v11. */
export const LEGACY = "legacy";
/** A saved phone: its version and id (newPhoneId's, or LEGACY). */
export type PhoneKey = { v: AndroidVersion; id: string };

const PHONE_ID = /^[0-9a-f]{16}$/;
const INFO = "phone.json", LEGACY_INFO = "legacy.json";

type ListableDir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
const isNotFound = (e: unknown) => (e as Error)?.name === "NotFoundError";

/** A new phone's id: 16 lowercase hex. */
export const newPhoneId = (rand: (a: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (a) => crypto.getRandomValues(a)): string =>
	Array.from(rand(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/** `k`'s id, refused unless it is a phone id or LEGACY (it names a folder). */
function idOf(k: PhoneKey): string {
	if (k.id !== LEGACY && !PHONE_ID.test(k.id)) throw new Error("not a phone id");
	return k.id;
}

/** A phone's data disk: its id the disk's instance, the store kwdisk:<name>-<version>-<id>; the pre-v11 phone's is the version's. */
export const phoneDisk = (k: PhoneKey): Disk => {
	const d = VERSIONS[k.v].disk;
	return k.id === LEGACY ? d : { name: d.name, version: d.version, instance: k.id };
};

/** A phone's lock, held while a tab runs it. */
export const phoneLock = (k: PhoneKey): string => (k.id === LEGACY ? lockOf(k.v) : savedLock(k.v, k.id));

/** Version `v`'s phones folder (made where `create`). */
async function phonesFolder(v: AndroidVersion, root: FileSystemDirectoryHandle | undefined, create: boolean): Promise<FileSystemDirectoryHandle> {
	return (await opfsRoot(root)).getDirectoryHandle(VERSIONS[v].phonesDir, { create });
}

/** Phone `k`'s saved phone: phonesDir/<id>/; LEGACY: savedPhone(v)'s folder and lock. */
export function phoneSlot(k: PhoneKey, root?: FileSystemDirectoryHandle): PhoneSlot {
	if (idOf(k) === LEGACY) return phoneSlotIn({ dir: VERSIONS[k.v].savedDir, parent: () => opfsRoot(root), v: k.v, lock: lockOf(k.v) });
	return phoneSlotIn({ dir: k.id, parent: () => phonesFolder(k.v, root, true), v: k.v, lock: phoneLock(k) });
}

/** Runs `f` on phone `k`'s save while no tab runs it (its lock, the pre-v11 one's lockOf), else "held". */
export function freePhone<T>(locks: Pick<LockManager, "request"> | undefined, k: PhoneKey, f: (slot: PhoneSlot) => Promise<T>, root?: FileSystemDirectoryHandle): Promise<T | "held"> {
	return whileFree(locks, [phoneLock(k)], () => f(phoneSlot(k, root)));
}

/**
 * A phone's setup when it was saved, as the drawer shows it; memoryMiB and variant are its machine's (null and "full"
 * in a phone.json written before v12).
 */
export interface PhoneSetup {
	android: AndroidVersion; screen: string; cpus: number; memoryMiB: number | null; variant: Variant; language: string; zone: string; location: string | null;
	apps: { count: number; names: string[] } | null;
}
/** phone.json (LEGACY: phonesDir/legacy.json); setup null: not known; by "agent": a phone an AI agent opened (its lasting mark). */
export interface PhoneInfo { name: string; setup: PhoneSetup | null; by?: "agent" }
export interface PhoneEntry { key: PhoneKey; info: PhoneInfo; saved: Saved | Unreadable }

const short = (x: unknown): x is string => typeof x === "string" && x.length <= 200;
const count = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;

/** A stored setup, else null (not known). */
function setupOf(x: unknown): PhoneSetup | null {
	if (typeof x !== "object" || x === null) return null;
	const s = x as Record<string, unknown>, a = s.apps as Record<string, unknown> | null;
	const apps = a === null ? null : typeof a === "object" && count(a.count) && Array.isArray(a.names) && a.names.every(short) ? { count: a.count, names: [...a.names] } : undefined;
	if (!ANDROID_VERSIONS.includes(s.android as AndroidVersion) || !short(s.screen) || !count(s.cpus) || !short(s.language) || !short(s.zone)) return null;
	if (!(s.location === null || short(s.location)) || apps === undefined) return null;
	const memoryMiB = Number.isSafeInteger(s.memoryMiB) && (s.memoryMiB as number) > 0 ? (s.memoryMiB as number) : null;
	return { android: s.android as AndroidVersion, screen: s.screen, cpus: s.cpus, memoryMiB, variant: s.variant === "lite" ? "lite" : "full", language: s.language, zone: s.zone, location: s.location, apps };
}

/** A phone's stored info, else null (none, or not a name by the rule). */
export async function readInfo(k: PhoneKey, root?: FileSystemDirectoryHandle): Promise<PhoneInfo | null> {
	try {
		const phones = await phonesFolder(k.v, root, false);
		const text = k.id === LEGACY ? await readText(phones, LEGACY_INFO) : await readText(await phones.getDirectoryHandle(idOf(k)), INFO);
		const o = text === null ? null : JSON.parse(text);
		const name = cleanName(o?.name);
		return name === null ? null : { name, setup: setupOf(o.setup), ...(o.by === "agent" ? { by: "agent" as const } : {}) };
	} catch {
		return null;
	}
}

/**
 * Writes phone `k`'s info whole (phone.json; LEGACY: legacy.json); the caller holds its lock. An info without the
 * agent's mark keeps a stored one (a rename, a save by the person).
 */
export async function writeInfo(k: PhoneKey, info: PhoneInfo, root?: FileSystemDirectoryHandle): Promise<void> {
	const by = info.by ?? (await readInfo(k, root))?.by;
	await putInfo(k, by ? { ...info, by } : info, root);
}

/** Writes `info` as it is: a new phone's (a loaded file, a received share) never takes a mark left in its folder. */
async function putInfo(k: PhoneKey, info: PhoneInfo, root?: FileSystemDirectoryHandle): Promise<void> {
	if (cleanName(info.name) !== info.name) throw new Error("the phone's name breaks the name rule");
	const phones = await phonesFolder(k.v, root, true);
	const dir = idOf(k) === LEGACY ? phones : await phones.getDirectoryHandle(k.id, { create: true });
	await writeWhole(dir, k.id === LEGACY ? LEGACY_INFO : INFO, JSON.stringify({ name: info.name, setup: info.setup, ...(info.by === "agent" ? { by: "agent" } : {}) }));
}

/** The ids of version `v`'s phone folders (none made). */
export async function phoneIds(v: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<string[]> {
	const ids: string[] = [];
	try {
		for await (const n of ((await phonesFolder(v, root, false)) as ListableDir).keys()) if (PHONE_ID.test(n)) ids.push(n);
	} catch (e) {
		if (!isNotFound(e) && !(e instanceof NoStore)) throw e;
	}
	return ids.sort();
}

/** When a listed phone was saved (ms), -Infinity where not known. */
const madeOf = (e: PhoneEntry): number => {
	const t = Date.parse((isSaved(e.saved) ? e.saved.manifest.made : e.saved.made) ?? "");
	return Number.isNaN(t) ? -Infinity : t;
};

/** Version `v`'s saved phones (a save read or not; the pre-v11 one too), newest first, unreadable last; a missing name made up. */
export async function listPhones(v: AndroidVersion, o: { root?: FileSystemDirectoryHandle; rand?: Parameters<typeof madeUpName>[1]; locks?: Pick<LockManager, "request"> } = {}): Promise<PhoneEntry[]> {
	const found: Array<{ key: PhoneKey; saved: Saved | Unreadable; info: PhoneInfo | null }> = [];
	for (const id of [LEGACY, ...await phoneIds(v, o.root)]) {
		const key = { v, id };
		const saved = await phoneSlot(key, o.root).read();
		if (saved) found.push({ key, saved, info: await readInfo(key, o.root) });
	}
	const taken = found.flatMap((f) => (f.info ? [f.info.name] : []));
	const locks = o.locks ?? globalThis.navigator?.locks;
	const out: PhoneEntry[] = [];
	for (const f of found) {
		let info = f.info;
		if (!info) {
			const made: PhoneInfo = { name: madeUpName(taken, o.rand), setup: null };
			// Written only while its lock is free, after a second read: a tab that held it may have named it.
			const got = await whileFree(locks, [phoneLock(f.key)], async () => {
				const now = await readInfo(f.key, o.root);
				if (now) return now;
				await writeInfo(f.key, made, o.root);
				return made;
			}).catch(() => made);
			info = got === "held" ? made : got;
			taken.push(info.name);
		}
		out.push({ key: f.key, info, saved: f.saved });
	}
	return out.sort((a, b) => Number(isUnreadable(a.saved)) - Number(isUnreadable(b.saved)) || madeOf(b) - madeOf(a) || 0);
}

/** Removes phone `k`: its folder (LEGACY: savedPhone(v)'s and legacy.json); never a data disk, never another phone's folder. */
export async function removePhone(k: PhoneKey, root?: FileSystemDirectoryHandle): Promise<void> {
	const id = idOf(k);
	if (id === LEGACY) await savedPhone(k.v).remove(root);
	let phones: FileSystemDirectoryHandle;
	try {
		phones = await phonesFolder(k.v, root, false);
	} catch {
		return;
	}
	await phones.removeEntry(id === LEGACY ? LEGACY_INFO : id, { recursive: true }).catch((e) => {
		if (!isNotFound(e)) throw e;
	});
}

/** The names of version `v`'s phones but `except`, as their info gives them. */
async function namesBut(v: AndroidVersion, except: string, root?: FileSystemDirectoryHandle): Promise<string[]> {
	const names: string[] = [];
	for (const id of [LEGACY, ...await phoneIds(v, root)]) {
		const info = id === except ? null : await readInfo({ v, id }, root);
		if (info) names.push(info.name);
	}
	return names;
}

/** A save of new phone `id`; its commit then names it: cleanName(m.name), else made up, apart from the others (uniqueName). */
export async function newPhoneWriter(v: AndroidVersion, id: string, m: Pick<SaveManifest, "name">, root?: FileSystemDirectoryHandle): Promise<SaveWriter & { readonly name: string | null }> {
	const k = { v, id };
	if (idOf(k) === LEGACY) throw new Error("not a phone id");
	const slot = phoneSlot(k, root);
	if ((await slot.read()) !== null) throw new Error("this phone id already holds a save");
	const save = await slot.begin();
	let name: string | null = null, committed = false;
	return {
		get name() { return name; },
		put: (n, b) => save.put(n, b),
		async commit(c) {
			await save.commit(c);
			committed = true;
			const taken = await namesBut(v, id, root);
			const chosen = uniqueName(cleanName(m.name) ?? madeUpName(taken), taken);
			await putInfo(k, { name: chosen, setup: null }, root);
			name = chosen;
		},
		// Once committed the phone is saved: an abort keeps it; before, its folder goes with it.
		async abort() {
			if (committed) return;
			await save.abort();
			await removePhone(k, root);
		},
	};
}

/** A loaded or received phone added as new phone `o.id` (the caller holds its lock): `put` writes its files; nothing replaced. */
export async function addPhone(v: AndroidVersion, m: SaveManifest, put: (save: SaveWriter) => Promise<void>, o: { id: string; root?: FileSystemDirectoryHandle }): Promise<{ key: PhoneKey; name: string; saved: Saved }> {
	const w = await newPhoneWriter(v, o.id, m, o.root);
	try {
		await put(w);
		await w.commit(m);
	} catch (e) {
		await w.abort().catch(() => {});
		throw e;
	}
	const key = { v, id: o.id };
	const saved = await phoneSlot(key, o.root).read();
	if (!isSaved(saved) || w.name === null) throw new Error("the added phone could not be read back from this browser");
	return { key, name: w.name, saved };
}

/** The phone whose data disk is IndexedDB database `db` (kwdisk:<name>-<version>-<id>), else null. */
function phoneOfStore(db: string): PhoneKey | null {
	for (const v of ANDROID_VERSIONS) {
		const d = VERSIONS[v].disk, prefix = `kwdisk:${d.name}-${d.version}-`;
		if (db.startsWith(prefix) && PHONE_ID.test(db.slice(prefix.length))) return { v, id: db.slice(prefix.length) };
	}
	return null;
}

/** Deletes IndexedDB database `name`; a delete another connection blocks fails (it completes on its own later). */
function deleteDb(name: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const r = indexedDB.deleteDatabase(name);
		r.onsuccess = () => resolve();
		r.onerror = () => reject(r.error);
		r.onblocked = () => reject(new Error("the data disk is open elsewhere"));
	});
}

/** Deletes, under its lock, each phone's data disk whose lock is free (seeded again at a continue); pre-v11 disks stay. */
export async function sweepDisks(o: { locks: LockManager; databases?: () => Promise<{ name?: string }[]>; remove?: (name: string) => Promise<void> }): Promise<string[]> {
	let dbs: { name?: string }[];
	try {
		dbs = await (o.databases ?? (() => indexedDB.databases()))();
	} catch {
		return [];
	}
	const remove = o.remove ?? deleteDb, gone: string[] = [];
	for (const { name } of dbs) {
		const k = name === undefined ? null : phoneOfStore(name);
		if (!k || name === undefined) continue;
		const r = await whileFree(o.locks, [phoneLock(k)], async () => (await remove(name), true)).catch(() => false);
		if (r === true) gone.push(name);
	}
	return gone;
}
