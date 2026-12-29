// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The files wasmdroid downloads before Start (kernel, snapshot set or switch diff, data disk, the image's front), kept in
// the browser's OPFS for the next visit, in each Android version's own folder (VERSIONS' storeDir). A file appears under its final name only after its SHA-256 matched, so a
// partial download is never trusted. Where OPFS is refused (a private window, an insecure context) the files
// live in memory for this visit.

import { opfsBlocker } from "../../js/web/opfs.ts";
import { VERSIONS, type AndroidVersion } from "./android-versions.ts";

export interface StoreItem {
	key: string;
	url: string;
	bytes: number;
	sha256: string;
	/** Which part of `url` holds the item (for the downloader); the store keeps the bytes it is given. */
	range?: { start: number; end: number };
}

export interface Store {
	/** False: memory only (OPFS refused). */
	readonly persistent: boolean;
	has(item: StoreItem): Promise<boolean>;
	/** Stores the stream; rejects, leaving nothing behind, on an abort, a failed write or a SHA-256 or size mismatch. */
	put(item: StoreItem, body: ReadableStream<Uint8Array>, onBytes: (n: number) => void, signal?: AbortSignal): Promise<void>;
	response(item: StoreItem): Promise<Response | null>;
	/** The stored file (OPFS's File, or the memory Blob), null when it is not stored whole. */
	file(item: StoreItem): Promise<Blob | null>;
	/** Removes the item's file; nothing when there is none. */
	remove(item: StoreItem): Promise<void>;
	/** The "/"-separated path under the OPFS root (HttpDiskSpec.front), null when memory only. */
	opfsPath(item: StoreItem): string | null;
	/** Removes every stored file that is not one of `keep`. */
	prune(keep: readonly StoreItem[]): Promise<void>;
}

const TMP = ".tmp";

export function fileNameOf(item: StoreItem): string {
	return `${item.key}-${item.sha256.slice(0, 16)}.bin`;
}

async function sha256Hex(data: Blob): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await data.arrayBuffer()));
	return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Throws unless `data` is `item`'s file. */
async function verify(item: StoreItem, data: Blob): Promise<void> {
	const got = await sha256Hex(data);
	if (got !== item.sha256) throw new Error(`${item.key}: sha256 ${got.slice(0, 12)}…, expected ${item.sha256.slice(0, 12)}…`);
	if (data.size !== item.bytes) throw new Error(`${item.key}: ${data.size} bytes, expected ${item.bytes}`);
}

/** Feeds `body` to `write`, counting bytes; stops at an abort. */
async function drain(body: ReadableStream<Uint8Array>, write: (chunk: Uint8Array) => Promise<void>, onBytes: (n: number) => void, signal?: AbortSignal): Promise<void> {
	const reader = body.getReader();
	try {
		for (;;) {
			signal?.throwIfAborted();
			const { done, value } = await reader.read();
			if (done) return;
			await write(value);
			onBytes(value.byteLength);
		}
	} catch (e) {
		await reader.cancel(e).catch(() => {});
		throw e;
	}
}

export function memoryStore(): Store {
	const files = new Map<string, Blob>();
	return {
		persistent: false,
		async has(item) {
			return files.get(fileNameOf(item))?.size === item.bytes;
		},
		async put(item, body, onBytes, signal) {
			const chunks: Uint8Array<ArrayBuffer>[] = [];
			await drain(body, async (c) => void chunks.push(c.slice()), onBytes, signal);
			const data = new Blob(chunks);
			await verify(item, data);
			files.set(fileNameOf(item), data);
		},
		async response(item) {
			const data = await this.file(item);
			return data ? new Response(data) : null;
		},
		async file(item) {
			const data = files.get(fileNameOf(item));
			return data?.size === item.bytes ? data : null;
		},
		async remove(item) {
			files.delete(fileNameOf(item));
		},
		opfsPath: () => null,
		async prune(keep) {
			const names = new Set(keep.map(fileNameOf));
			for (const n of [...files.keys()]) if (!names.has(n)) files.delete(n);
		},
	};
}

// A file handle's move(name) renames it in place (Chrome, Safari 17+); Firefox has no move() on OPFS files.
type MovableFile = FileSystemFileHandle & { move?(name: string): Promise<void> };
type ListableDir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };

const isNotFound = (e: unknown) => (e as Error)?.name === "NotFoundError";

/** Removes `name` from `dir`; nothing when there is none. */
export async function removeQuietly(dir: FileSystemDirectoryHandle, name: string): Promise<void> {
	try {
		await dir.removeEntry(name);
	} catch (e) {
		if (!isNotFound(e)) throw e;
	}
}

/**
 * The store over OPFS folder `dir`, named `name` under the root. `tag`: the tab's number, in its temporary files'
 * names, so two tabs that download one file at once never write the same temporary file.
 */
function opfsStore(dir: FileSystemDirectoryHandle, name: string, tag?: number): Store {
	const sizeOf = async (name: string) => {
		try {
			return (await (await dir.getFileHandle(name)).getFile()).size;
		} catch (e) {
			if (isNotFound(e)) return null;
			throw e;
		}
	};
	return {
		persistent: true,
		async has(item) {
			return (await sizeOf(fileNameOf(item))) === item.bytes;
		},
		async put(item, body, onBytes, signal) {
			const name = fileNameOf(item);
			const tmp = tag === undefined ? name + TMP : `${name}.${tag}${TMP}`;
			try {
				const handle = await dir.getFileHandle(tmp, { create: true }) as MovableFile;
				const out = await handle.createWritable();
				try {
					await drain(body, (c) => out.write(c as Uint8Array<ArrayBuffer>), onBytes, signal);
				} catch (e) {
					await out.abort(e).catch(() => {});
					throw e;
				}
				await out.close();
				await verify(item, await handle.getFile());
				// Another tab stored it meanwhile: its file stays, which a page may read already.
				if ((await sizeOf(name)) === item.bytes) {
					await dir.removeEntry(tmp);
					return;
				}
				if (typeof handle.move === "function") {
					await handle.move(name);
				} else {
					const dst = await (await dir.getFileHandle(name, { create: true })).createWritable();
					await dst.write(await handle.getFile());
					await dst.close();
					await dir.removeEntry(tmp);
				}
			} catch (e) {
				await removeQuietly(dir, tmp).catch(() => {});
				throw e;
			}
		},
		async response(item) {
			const data = await this.file(item);
			return data ? new Response(data) : null;
		},
		async file(item) {
			try {
				const data = await (await dir.getFileHandle(fileNameOf(item))).getFile();
				return data.size === item.bytes ? data : null;
			} catch (e) {
				if (isNotFound(e)) return null;
				throw e;
			}
		},
		async remove(item) {
			await removeQuietly(dir, fileNameOf(item));
		},
		opfsPath: (item) => `${name}/${fileNameOf(item)}`,
		async prune(keep) {
			const names = new Set(keep.map(fileNameOf));
			const stored: string[] = [];
			for await (const n of (dir as ListableDir).keys()) stored.push(n);
			for (const n of stored) if (!names.has(n)) await removeQuietly(dir, n);
		},
	};
}

/** The bytes of the files in version `v`'s store folder (its download); 0 with no folder or OPFS. Nothing is made. */
export async function storedBytes(v: AndroidVersion, root?: FileSystemDirectoryHandle): Promise<number> {
	if (!root && opfsBlocker()) return 0;
	let bytes = 0;
	try {
		const dir = await (root ?? await navigator.storage.getDirectory()).getDirectoryHandle(VERSIONS[v].storeDir) as ListableDir;
		for await (const name of dir.keys()) {
			// A temporary file may go between the listing and the read.
			bytes += await dir.getFileHandle(name).then(async (h) => (await h.getFile()).size, () => 0);
		}
	} catch {
		// no folder, or one that cannot be read
	}
	return bytes;
}

/**
 * Version `v`'s store over its OPFS folder (under `root`, default the OPFS root; 17's is "wasmdroid"), else
 * memoryStore(); `o.tag`: the tab's number (opfsStore). The set worker keeps a switch's temporary file there too.
 */
export async function openStore(v: AndroidVersion, root?: FileSystemDirectoryHandle, o: { tag?: number } = {}): Promise<Store> {
	const name = VERSIONS[v].storeDir;
	try {
		if (!root && opfsBlocker()) return memoryStore();
		return opfsStore(await (root ?? await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true }), name, o.tag);
	} catch {
		return memoryStore();
	}
}

/** Asks the browser not to evict the stored files; false where it refuses or cannot. */
export async function askPersist(): Promise<boolean> {
	try {
		return (await navigator.storage.persist()) === true;
	} catch {
		return false;
	}
}

/** Removes version `v`'s store folder (under `root`) with its files; resolves to the bytes they held, 0 where there is none. */
export async function deleteAll(v: AndroidVersion, root?: FileSystemDirectoryHandle, pauseMs = 400): Promise<number> {
	const name = VERSIONS[v].storeDir;
	if (!root && opfsBlocker()) return 0;
	const top = root ?? await navigator.storage.getDirectory();
	let dir: FileSystemDirectoryHandle;
	try {
		dir = await top.getDirectoryHandle(name);
	} catch (e) {
		if (isNotFound(e)) return 0;
		throw e;
	}
	let bytes = 0;
	for await (const n of (dir as ListableDir).keys()) {
		try {
			bytes += (await (await dir.getFileHandle(n)).getFile()).size;
		} catch {
			// an entry that cannot be read counts 0
		}
	}
	// Handles of a just-closed page's workers can refuse the removal for a moment: retry, 5 tries in all.
	for (let tries = 1; ; tries++) {
		try {
			await top.removeEntry(name, { recursive: true });
			return bytes;
		} catch (e) {
			if (isNotFound(e) || tries >= 5) throw e;
			await new Promise((r) => setTimeout(r, pauseMs));
		}
	}
}
