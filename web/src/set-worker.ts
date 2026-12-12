// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The set worker (android-set-restore.ts starts it): a module worker that rebuilds a held set into a switch's
// temporary file in the visit's store folder (each job names it; a FileSystemSyncAccessHandle, which only a dedicated worker has) and
// decodes a set or a switch diff into the new phone's memory, shared with the page (set-decode.ts). One zstd decoder.
import type { KwpsetHead } from "../../js/core/kwpset.ts";
import { ZstdDecoder } from "../../js/core/zstd.ts";
import { rebuildTo, restoreInto, setDecodeError, SetDecodeError, type SyncFile } from "./set-decode.ts";
import { removeQuietly } from "./wasmdroid-store.ts";

/**
 * A job: "rebuild" full set `base` into temporary file `temp`; "restore" `set` into `memory`, a switch diff reading
 * `temp` (rebuilt from the full set of sha256 `fromSha256`); "drop" `temp`; "abort" stops job `id`, which answers.
 * `dir` is the temporary file's folder: the visit's store folder (wasmdroid-store.ts openStore).
 */
export type SetJob =
	| { op: "rebuild"; id: number; base: Blob; dir: string; temp: string }
	| { op: "restore"; id: number; set: Blob; dir: string; temp: string | null; fromSha256: string | null; memory: SharedArrayBuffer }
	| { op: "drop"; id: number; dir: string; temp: string }
	| { op: "abort"; id: number };

export interface SetRebuilt { id: number; ok: true; pages: number; ms: number }
/** `gpu` is transferred; `used` is one byte per 64 KiB chunk of the memory, 1 where a page went. */
export interface SetRestored { id: number; ok: true; gpu: ArrayBuffer; used: Uint8Array; head: KwpsetHead; input: Uint8Array; ms: number }
export interface SetDropped { id: number; ok: true }
export interface SetFailed { id: number; ok: false; kind: SetDecodeError["kind"]; why: string }
export type SetReply = SetRebuilt | SetRestored | SetDropped | SetFailed;

/** The folder of temporary files: `open` a file (created with `create`), `remove` one (nothing when there is none). */
export interface TempFolder {
	open(name: string, create: boolean): Promise<SyncFile>;
	remove(name: string): Promise<void>;
}

/** FileSystemSyncAccessHandle's calls used here (lib.dom lacks the worker-only parts). */
interface SyncAccessHandle {
	read(into: Uint8Array, o: { at: number }): number;
	write(from: Uint8Array, o: { at: number }): number;
	truncate(n: number): void;
	flush(): void;
	close(): void;
}
type SyncFileHandle = FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncAccessHandle> };

/** Store folder `name` under `root` (default the OPFS root), its files opened with sync access handles. */
export async function opfsTemps(name: string, root?: FileSystemDirectoryHandle): Promise<TempFolder> {
	const dir = await (root ?? await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
	return {
		async open(name, create) {
			const h = await ((await dir.getFileHandle(name, { create })) as SyncFileHandle).createSyncAccessHandle();
			return { read: (into, at) => h.read(into, { at }), write: (from, at) => h.write(from, { at }), truncate: (n) => h.truncate(n), flush: () => h.flush(), close: () => h.close() };
		},
		remove: (name) => removeQuietly(dir, name),
	};
}

/** `make`'s promise, made once; again after it rejects. */
function once<T>(make: () => Promise<T>): () => Promise<T> {
	let p: Promise<T> | undefined;
	return () => (p ??= make().catch((e: unknown) => {
		p = undefined;
		throw e;
	}));
}

function closeQuietly(f: SyncFile | undefined): void {
	try {
		f?.close();
	} catch {}
}

/**
 * The worker's handler: each job but "abort" gets one `reply`, a failure too (its SetDecodeError's kind and message).
 * The temporary file goes after a failed rebuild and after every restore that read it.
 */
export function setJobs(o: { folder: (dir: string) => Promise<TempFolder>; zstd: () => Promise<ZstdDecoder>; reply: (r: SetReply, transfer: Transferable[]) => void }): (job: SetJob) => void {
	const folders = new Map<string, () => Promise<TempFolder>>(), zstd = once(o.zstd);
	const folder = (dir: string) => {
		let f = folders.get(dir);
		if (!f) folders.set(dir, (f = once(() => o.folder(dir))));
		return f();
	};
	const running = new Map<number, AbortController>();
	const open = async (dir: TempFolder, name: string, create: boolean) => {
		try {
			return await dir.open(name, create);
		} catch (e) {
			throw new SetDecodeError("storage", `${name}: ${setDecodeError(e).message}`, { cause: e });
		}
	};
	const run = async (job: Exclude<SetJob, { op: "abort" }>, signal: AbortSignal): Promise<[SetReply, Transferable[]]> => {
		if (job.op === "drop") {
			await (await folder(job.dir)).remove(job.temp);
			return [{ id: job.id, ok: true }, []];
		}
		const z = await zstd();
		if (job.op === "rebuild") {
			const dir = await folder(job.dir);
			let out: SyncFile | undefined;
			try {
				out = await open(dir, job.temp, true);
				const r = await rebuildTo(job.base, out, z, signal);
				out.close();
				return [{ id: job.id, ok: true, pages: r.pages, ms: r.ms }, []];
			} catch (e) {
				closeQuietly(out);
				await dir.remove(job.temp).catch(() => {});
				throw e;
			}
		}
		const memory = new Uint8Array(job.memory);
		let r: Awaited<ReturnType<typeof restoreInto>>;
		if (job.temp === null) r = await restoreInto(job.set, null, memory, z, signal);
		else {
			const dir = await folder(job.dir);
			let file: SyncFile | undefined;
			try {
				file = await open(dir, job.temp, false);
				r = await restoreInto(job.set, { sha256: job.fromSha256 ?? "", file }, memory, z, signal);
			} finally {
				closeQuietly(file);
				await dir.remove(job.temp).catch(() => {});
			}
		}
		return [{ id: job.id, ok: true, gpu: r.gpu.buffer, used: r.used, head: r.file.head, input: r.file.input, ms: r.ms }, [r.gpu.buffer]];
	};
	return (job) => {
		if (job.op === "abort") return void running.get(job.id)?.abort(new DOMException("the page stopped it", "AbortError"));
		const stop = new AbortController();
		running.set(job.id, stop);
		void run(job, stop.signal).then(([r, transfer]) => o.reply(r, transfer), (e: unknown) => {
			const err = setDecodeError(e, stop.signal);
			o.reply({ id: job.id, ok: false, kind: err.kind, why: err.message }, []);
		}).finally(() => running.delete(job.id));
	};
}

// A dedicated worker answers its page; imported elsewhere (the tests), the module only exports.
if (typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope === "function") {
	const scope = globalThis as unknown as {
		postMessage(msg: SetReply, transfer: Transferable[]): void;
		addEventListener(type: "message", fn: (e: MessageEvent<SetJob>) => void): void;
	};
	const take = setJobs({ folder: (dir) => opfsTemps(dir), zstd: () => ZstdDecoder.create(), reply: (r, transfer) => scope.postMessage(r, transfer) });
	scope.addEventListener("message", (e) => take(e.data));
}
