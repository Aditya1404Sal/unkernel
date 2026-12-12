// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's side of the set worker (set-worker.ts): a switch's rebuild of the held set it starts from, one per
// temporary file, and the restore of a set or a switch diff into a new phone's memory, which the worker shares. A diff's
// restore waits for its rebuild however long it takes: nothing here has a timer.
import { kwpsetSnapshot } from "../../js/core/kwpset.ts";
import { newSnapshotMemory, setUsedChunks, type KernelSnapshot } from "../../js/core/snapshot.ts";
import type { SetPlan } from "./android-sets.ts";
import { SetDecodeError, setDecodeError } from "./set-decode.ts";
import type { SetJob, SetRebuilt, SetReply, SetRestored } from "./set-worker.ts";
import { fileNameOf, type StoreItem } from "./wasmdroid-store.ts";

/** The set worker, a module worker of its own, which Vite bundles for the page. */
export const spawnSetWorker = (): Worker => new Worker(new URL("./set-worker.ts", import.meta.url), { type: "module", name: "set" });

type Rebuilt = { pages: number; ms: number };

const stopped = (signal: AbortSignal) => setDecodeError(signal.reason, signal);
const MiB = (n: number) => Math.round(n / 1048576);
const secs = (ms: number) => (ms / 1000).toFixed(1);

/** `p`, or a rejection ("aborted") once `signal` aborts first; `p` itself goes on. */
function untilAborted<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
	if (signal.aborted) return Promise.reject(stopped(signal));
	return new Promise<T>((resolve, reject) => {
		const stop = () => reject(stopped(signal));
		signal.addEventListener("abort", stop, { once: true });
		void p.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
	});
}

/** `worker` starts a set worker (spawnSetWorker); `say` takes progress lines; `file` is the store's (Store.file); `dir` its OPFS folder, where the temporary files go. */
export interface SetRestorerOptions { worker: () => Worker; say: (line: string) => void; file: (item: StoreItem) => Promise<Blob | null>; dir: string }

export class SetRestorer {
	readonly #o: SetRestorerOptions;
	#worker: Worker | null = null;
	#id = 0;
	readonly #calls = new Map<number, { done: (r: SetReply) => void; fail: (e: unknown) => void }>();
	/** Each temporary file's rebuild, while it runs and once it is done; `stop` ends it (drop). */
	readonly #rebuilds = new Map<string, { result: Promise<Rebuilt>; stop: AbortController }>();
	/** Each temporary file's last job, settled: a job on a file starts after it. */
	readonly #temps = new Map<string, Promise<void>>();

	constructor(o: SetRestorerOptions) {
		this.#o = o;
	}

	/**
	 * Rebuild the full set `base` into temporary file `temp`, once per file: a call while one runs or after it was done
	 * gets that one, and its `signal` stops only its own wait. A failed or stopped rebuild is forgotten.
	 */
	rebuild(base: Blob, temp: string, signal: AbortSignal): Promise<Rebuilt> {
		const had = this.#rebuilds.get(temp);
		if (had) return untilAborted(had.result, signal);
		const stop = new AbortController(), both = AbortSignal.any([signal, stop.signal]);
		this.#o.say(`rebuilding the held set this switch starts from (${MiB(base.size)} MiB)`);
		const result = this.#onTemp(temp, () => this.#post<SetRebuilt>((id) => ({ op: "rebuild", id, base, dir: this.#o.dir, temp }), both)).then((r) => {
			this.#o.say(`rebuilt the held set: ${r.pages} pages in ${secs(r.ms)} s`);
			return { pages: r.pages, ms: r.ms };
		});
		const entry = { result, stop };
		const forget = () => {
			if (this.#rebuilds.get(temp) === entry) this.#rebuilds.delete(temp);
		};
		this.#rebuilds.set(temp, entry);
		result.catch(forget);
		both.addEventListener("abort", forget, { once: true });
		return result;
	}

	/**
	 * The snapshot of `set` decoded into a new memory of `memoryBytes` (shared with the worker), its used chunks set. A
	 * diff plan's restore waits for its temporary file's rebuild, or starts one from the store's file of `plan.base`.
	 */
	async restore(o: { set: Blob; plan: SetPlan; memoryBytes: number; signal: AbortSignal }): Promise<KernelSnapshot> {
		const { plan, signal } = o;
		const temp = plan.kind === "diff" ? fileNameOf(plan.temp) : null;
		try {
			if (plan.kind === "diff" && temp) {
				const had = this.#rebuilds.get(temp);
				if (had) await untilAborted(had.result, signal);
				else {
					const base = await this.#o.file(plan.base);
					if (!base) throw new SetDecodeError("storage", `${fileNameOf(plan.base)}, the set this switch starts from, is no longer stored`);
					await this.rebuild(base, temp, signal);
				}
			}
			const memory = newSnapshotMemory(o.memoryBytes, true);
			if (typeof SharedArrayBuffer !== "function" || !(memory.buffer instanceof SharedArrayBuffer))
				throw new SetDecodeError("storage", "the phone's memory cannot be shared with the set worker (no SharedArrayBuffer here)");
			const job = (id: number): SetJob => ({
				op: "restore", id, set: o.set, dir: this.#o.dir, temp, fromSha256: plan.kind === "diff" ? plan.base.sha256 : null, memory: memory.buffer as SharedArrayBuffer,
			});
			// The worker removes the temporary file once a restore has read it.
			const r = temp
				? await this.#onTemp(temp, () => (this.#rebuilds.delete(temp), this.#post<SetRestored>(job, signal)))
				: await this.#post<SetRestored>(job, signal);
			const snapshot = kwpsetSnapshot({ head: r.head, input: r.input }, memory, new Uint8Array(r.gpu));
			setUsedChunks(memory, r.used);
			this.#o.say(`decoded the ${plan.kind === "diff" ? "switch diff" : "set"} into ${MiB(o.memoryBytes)} MiB of memory in ${secs(r.ms)} s`);
			return snapshot;
		} finally {
			this.#idle();
		}
	}

	/** Remove temporary file `temp`, after its rebuild, if one runs, has stopped. */
	async drop(temp: string): Promise<void> {
		const had = this.#rebuilds.get(temp);
		this.#rebuilds.delete(temp);
		had?.stop.abort(new DOMException("its temporary file was dropped", "AbortError"));
		try {
			await this.#onTemp(temp, () => this.#post((id) => ({ op: "drop", id, dir: this.#o.dir, temp })));
		} finally {
			this.#idle();
		}
	}

	/** Run `job` after the last job on file `temp` has settled. */
	#onTemp<T>(temp: string, job: () => Promise<T>): Promise<T> {
		const p = (this.#temps.get(temp) ?? Promise.resolve()).then(job);
		const settled = p.then(() => {}, () => {});
		this.#temps.set(temp, settled);
		void settled.then(() => {
			if (this.#temps.get(temp) === settled) this.#temps.delete(temp);
		});
		return p;
	}

	/** Post job `make(id)` to the worker; its answer, or a SetDecodeError. `signal` asks the worker to stop the job. */
	#post<R extends SetReply>(make: (id: number) => SetJob, signal?: AbortSignal): Promise<R> {
		if (signal?.aborted) return Promise.reject(stopped(signal));
		const id = ++this.#id, w = (this.#worker ??= this.#spawn());
		return new Promise<R>((resolve, reject) => {
			const abort = () => w.postMessage({ op: "abort", id } satisfies SetJob);
			const end = () => {
				this.#calls.delete(id);
				signal?.removeEventListener("abort", abort);
			};
			this.#calls.set(id, {
				done: (r) => (end(), r.ok ? resolve(r as R) : reject(new SetDecodeError(r.kind, r.why))),
				fail: (e) => (end(), reject(e)),
			});
			signal?.addEventListener("abort", abort, { once: true });
			try {
				w.postMessage(make(id));
			} catch (e) {
				this.#calls.get(id)?.fail(setDecodeError(e));
			}
		});
	}

	#spawn(): Worker {
		const w = this.#o.worker();
		// A worker that fails (it did not start, it crashed) fails every job it had.
		const fail = (why: string) => {
			if (this.#worker === w) this.#worker = null;
			w.terminate();
			const err = new SetDecodeError("storage", why);
			for (const c of [...this.#calls.values()]) c.fail(err);
		};
		w.onmessage = (e: MessageEvent<SetReply>) => this.#calls.get(e.data.id)?.done(e.data);
		w.onerror = (e: ErrorEvent) => {
			e.preventDefault();
			fail(`the set worker failed: ${e.message || "it did not start"}`);
		};
		w.onmessageerror = () => fail("a set worker's answer could not be read");
		return w;
	}

	/** End the worker when no job runs: its decoder's memory goes with it, and the next job starts another. */
	#idle(): void {
		if (this.#calls.size || !this.#worker) return;
		this.#worker.terminate();
		this.#worker = null;
	}
}
