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
//   node --test test/snapshot-hold.test.ts
//   UNKERNEL_TEST_KERNEL=path ...   # another bundle instead of the bundled kernel
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";
import path from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createKernel, type KernelHandle, type KernelSnapshot } from "../js/node.ts";

const kernel = process.env.UNKERNEL_TEST_KERNEL ? path.resolve(process.env.UNKERNEL_TEST_KERNEL) : undefined;
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc") as () => void;
const MiB = 1048576;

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

/** snapshot({ commit, hold: "continue" }), asked again while requests are in flight at the snapshot point. */
async function keptSnapshot(vm: KernelHandle): Promise<{ bytes: number; copied: number }> {
	for (let i = 0; ; i++) {
		try {
			const s: KernelSnapshot = await vm.snapshot({ commit: () => {}, hold: () => "continue" });
			return { bytes: s.memory.byteLength, copied: s.memory.byteLength - (s.freeBytes ?? 0) };
		} catch (e) {
			if (i >= 40 || !/in flight/.test(String((e as Error)?.message))) throw e;
			await new Promise((r) => setTimeout(r, 50));
		}
	}
}

const MODES = [
	{ name: "worker, 2 GiB", worker: true, memoryMiB: 2048, measure: () => process.memoryUsage().rss, what: "resident size" },
	{ name: "inline, 256 MiB", worker: false, memoryMiB: 256, measure: () => process.memoryUsage().external, what: "external memory (array buffers included)" },
] as const;

test("a kept hold frees its snapshot memory", async (t) => {
	for (const mode of MODES) await t.test(mode.name, async (t) => {
		const vm = await createKernel({ kernel, worker: mode.worker, memoryMiB: mode.memoryMiB, log: () => {} });
		t.after(() => vm.stop({ reason: "test cleanup" }));
		assert.equal((await vm.exec("sh", ["-c", "echo up"])).stdout, "up\n");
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
		const mib = (n: number) => `${(n / MiB).toFixed(0)} MiB`;
		const seen = `${mode.what} after each kept snapshot: ${levels.map(mib).join(", ")}; ${mib(first!.copied)} copied per snapshot`;
		t.diagnostic(seen);
		assert.ok(levels[4]! < levels[0]! + slack, seen);
		assert.equal((await vm.exec("sh", ["-c", "echo still"])).stdout, "still\n");
	});
});
