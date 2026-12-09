// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// snapshot({ commit, hold }) whose hold answers "continue", five times on one
// running machine: the kernel keeps none of the snapshots once each hold has
// ended, so the memory copies go with the caller's last reference. In worker
// mode at 2 GiB (as a page runs it) the copy is a SharedArrayBuffer the worker
// shares with this thread (newSnapshotMemory), so it lives on while the worker
// holds it; this thread's arrayBuffers count only its own buffers, so the
// process's resident size measures it, after a garbage collection in every
// thread (the worker's through the inspector: nothing else asks a worker to
// collect, and a shared buffer's size does not hasten its collection). Inline,
// at 256 MiB, this thread's external memory does (it includes its arrayBuffers).
//
// snapshot({ inPlace, commit, hold }): the hold reads the kernel's own memory,
// parked, instead of a copy: in worker mode (2 CPUs, so the memory is shared)
// a view of its SharedArrayBuffer whose bytes change once the guest runs on (a
// copy's would not); inline, the kernel's memory buffer itself, with no copy
// in this thread's arrayBuffers.
//
//   node --test test/snapshot-hold.test.ts
//   UNKERNEL_TEST_KERNEL=path ...   # another bundle instead of the bundled kernel
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";
import path from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createKernel, type KernelHandle, type KernelInstance, type KernelSnapshot, type SnapshotOptions } from "../js/node.ts";

const kernel = process.env.UNKERNEL_TEST_KERNEL ? path.resolve(process.env.UNKERNEL_TEST_KERNEL) : undefined;
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc") as () => void;
const MiB = 1048576;
const mib = (n: number) => `${(n / MiB).toFixed(0)} MiB`;

// The worker threads of this process, each asked through the inspector (HeapProfiler.collectGarbage).
const inspector = new Session();
inspector.connect();
after(() => inspector.disconnect());
const workers = new Set<string>();
const answers = new Map<number, () => void>();
let asked = 0;
inspector.on("NodeWorker.attachedToWorker", (m) => void workers.add(m.params.sessionId));
inspector.on("NodeWorker.detachedFromWorker", (m) => void workers.delete(m.params.sessionId));
inspector.on("NodeWorker.receivedMessageFromWorker", (m) => {
	const { id } = JSON.parse(m.params.message) as { id?: number };
	if (id !== undefined) answers.get(id)?.();
});
await inspector.post("NodeWorker.enable", { waitForDebuggerOnStart: false });

/** A garbage collection in every worker thread (each answer awaited for at most 5 s). */
function collectWorkers(): Promise<unknown> {
	return Promise.all([...workers].map((sessionId) => new Promise<void>((done) => {
		const id = ++asked;
		const timer = setTimeout(done, 5000);
		answers.set(id, () => {
			clearTimeout(timer);
			answers.delete(id);
			done();
		});
		void inspector.post("NodeWorker.sendMessageToWorker", { sessionId, message: JSON.stringify({ id, method: "HeapProfiler.collectGarbage" }) });
	})));
}

/** Every thread collected a few times, with time for a buffer that two threads shared to go. */
async function settle(): Promise<void> {
	for (let i = 0; i < 5; i++) {
		gc();
		await collectWorkers();
		await new Promise((r) => setTimeout(r, 100));
	}
}

/** snapshot(opts), asked again while requests are in flight at the snapshot point. */
async function quietSnapshot(vm: KernelHandle, opts: SnapshotOptions): Promise<KernelSnapshot> {
	for (let i = 0; ; i++) {
		try {
			return await vm.snapshot(opts);
		} catch (e) {
			if (i >= 40 || !/in flight/.test(String((e as Error)?.message))) throw e;
			await new Promise((r) => setTimeout(r, 50));
		}
	}
}

/** snapshot({ commit, hold: "continue" }), asked again while requests are in flight at the snapshot point. */
async function keptSnapshot(vm: KernelHandle): Promise<{ bytes: number; copied: number }> {
	const s = await quietSnapshot(vm, { commit: () => {}, hold: () => "continue" });
	return { bytes: s.memory.byteLength, copied: s.memory.byteLength - (s.freeBytes ?? 0) };
}

/** A machine of `mode` that answers a command, stopped when `t` ends. */
async function bootFor(t: { after(fn: () => unknown): void }, mode: { worker: boolean; cpus?: number; memoryMiB: number }): Promise<KernelHandle> {
	const vm = await createKernel({ kernel, worker: mode.worker, cpus: mode.cpus, memoryMiB: mode.memoryMiB, log: () => {} });
	t.after(() => vm.stop({ reason: "test cleanup" }));
	assert.equal((await vm.exec("sh", ["-c", "echo up"])).stdout, "up\n");
	return vm;
}

const MODES = [
	{ name: "worker, 2 GiB", worker: true, memoryMiB: 2048, measure: () => process.memoryUsage().rss, what: "resident size" },
	{ name: "inline, 256 MiB", worker: false, memoryMiB: 256, measure: () => process.memoryUsage().external, what: "external memory (array buffers included)" },
] as const;

test("a kept hold frees its snapshot memory", async (t) => {
	for (const mode of MODES) await t.test(mode.name, async (t) => {
		const vm = await bootFor(t, mode);
		const levels: number[] = [];
		let first: { bytes: number; copied: number } | undefined;
		for (let i = 0; i < 5; i++) {
			const s = await keptSnapshot(vm);
			first ??= s;
			await settle();
			levels.push(mode.measure());
		}
		assert.equal(first!.bytes, mode.memoryMiB * MiB);
		// Inline the measure counts each copy whole; the resident size, only the pages it copied.
		const slack = mode.worker ? 2 * first!.copied : first!.bytes;
		const seen = `${mode.what} after each kept snapshot: ${levels.map(mib).join(", ")}; ${mib(first!.copied)} copied per snapshot`;
		t.diagnostic(seen);
		assert.ok(levels[4]! < levels[0]! + slack, seen);
		assert.equal((await vm.exec("sh", ["-c", "echo still"])).stdout, "still\n");
	});
});

/** The modes of the inPlace tests: a page's (worker, SMP so the memory is shared, 2 GiB) and inline (UP, unshared). */
const IN_PLACE = [
	{ name: "worker, 2 CPUs, 2 GiB", worker: true, cpus: 2, memoryMiB: 2048 },
	{ name: "inline, 256 MiB", worker: false, cpus: 1, memoryMiB: 256 },
] as const;

/** Pages marked in a bitmap of one bit per page. */
function marked(bits: Uint8Array): number {
	let n = 0;
	for (const b of bits) for (let x = b; x; x &= x - 1) n++;
	return n;
}

/** A sum over the bytes of the pages `s` does not mark free (within its bitmap; without one, all of them). */
function usedSum(s: KernelSnapshot): number {
	const free = s.freePages ?? new Uint8Array(s.memory.byteLength / 32768);
	const words = new Int32Array(s.memory.buffer, s.memory.byteOffset, s.memory.byteLength / 4);
	const pages = Math.min(free.length * 8, s.memory.byteLength / 4096);
	let h = 0;
	for (let p = 0; p < pages; p++) {
		if ((free[p >> 3]! >> (p & 7)) & 1) continue;
		for (let i = p << 10, end = i + 1024; i < end; i++) h = (Math.imul(h, 31) + words[i]!) | 0;
	}
	return h;
}

test("inPlace gives the kernel's own memory", async (t) => {
	for (const mode of IN_PLACE) await t.test(mode.name, async (t) => {
		const vm = await bootFor(t, mode);
		gc();
		const before = process.memoryUsage().arrayBuffers;
		let grew = 0, sum = 0;
		const s = await quietSnapshot(vm, {
			inPlace: true, commit: () => {}, hold: (snap) => {
				gc();
				grew = process.memoryUsage().arrayBuffers - before;
				sum = usedSum(snap);
				return "continue";
			},
		});
		t.diagnostic(`arrayBuffers over the hold: ${mib(grew)}; a copy would hold ${mib(s.memory.byteLength - (s.freeBytes ?? 0))}`);
		assert.equal(s.memory.byteLength, mode.memoryMiB * MiB);
		if (mode.worker) assert.ok(s.memory.buffer instanceof SharedArrayBuffer, "a SharedArrayBuffer");
		else assert.ok(s.memory.buffer === (vm as KernelInstance).kernel.memory.buffer, "the kernel's memory buffer itself");
		assert.ok(grew < 64 * MiB, `arrayBuffers rose by ${mib(grew)}`);
		// No copy reached this thread: the guest runs on in this memory, so its used pages change (a copy's would not).
		assert.equal((await vm.exec("sh", ["-c", "echo on"])).stdout, "on\n");
		assert.notEqual(usedSum(s), sum, "the bytes change as the guest runs on");
	});
});

test("inPlace marks free pages", async (t) => {
	for (const mode of IN_PLACE) await t.test(mode.name, async (t) => {
		const vm = await bootFor(t, mode);
		let seen: KernelSnapshot | undefined;
		await quietSnapshot(vm, { inPlace: true, commit: () => {}, hold: (snap) => (seen = snap, "continue") });
		assert.ok(seen!.freePages instanceof Uint8Array, "freePages is set");
		assert.ok(seen!.freeBytes! > 0, "the kernel reported free pages");
		assert.equal(marked(seen!.freePages!) * 4096, seen!.freeBytes);
		assert.ok(seen!.freePages!.length * 8 <= Math.ceil(seen!.memory.byteLength / 4096) + 7, "one bit per page of the memory at most");
		// Every other snapshot has none.
		const copied = await quietSnapshot(vm, { commit: () => {}, hold: () => "continue" });
		assert.equal(copied.freePages, undefined);
	});
});

test("inPlace needs commit and hold", async (t) => {
	for (const mode of IN_PLACE) await t.test(mode.name, async (t) => {
		const vm = await bootFor(t, mode);
		const commit = () => {}, hold = () => "continue" as const;
		for (const opts of [{ inPlace: true }, { inPlace: true, stop: true }, { inPlace: true, commit }, { inPlace: true, hold }] as SnapshotOptions[]) {
			let p: Promise<KernelSnapshot> | undefined;
			assert.doesNotThrow(() => (p = vm.snapshot(opts)));
			await assert.rejects(p!, (e: unknown) => e instanceof TypeError && /^snapshot: inPlace needs commit and hold$|^snapshot: hold must be a function, and needs commit$/.test(e.message), JSON.stringify(Object.keys(opts)));
		}
		assert.equal((await vm.exec("sh", ["-c", "echo still"])).stdout, "still\n");
	});
});

test("inPlace in worker mode needs the kernel's memory shared", async (t) => {
	const vm = await bootFor(t, { worker: true, cpus: 1, memoryMiB: 256 });
	await assert.rejects(quietSnapshot(vm, { inPlace: true, commit: () => {}, hold: () => "continue" }), /^Error: snapshot: in-place needs shared memory$/);
	assert.equal((await vm.exec("sh", ["-c", "echo still"])).stdout, "still\n");
});

test("the guest runs on after an inPlace hold", async (t) => {
	for (const mode of IN_PLACE) await t.test(mode.name, async (t) => {
		const vm = await bootFor(t, mode);
		for (let i = 0; i < 2; i++) {
			let inPlace = false;
			const s = await quietSnapshot(vm, { inPlace: true, commit: () => {}, hold: async (snap) => (inPlace = !!snap.freePages, "continue" as const) });
			assert.ok(inPlace, "the hold read the memory in place");
			assert.equal(s.memory.byteLength, mode.memoryMiB * MiB);
			assert.equal((await vm.exec("sh", ["-c", `echo run ${i}`])).stdout, `run ${i}\n`);
		}
		assert.equal((await vm.exec("sh", ["-c", "echo 3 > /tmp/n; cat /tmp/n"])).stdout, "3\n");
	});
});
