// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's side of the set worker (src/android-set-restore.ts): one rebuild per temporary file, a switch diff's
// restore that waits for its rebuild (or starts it), a memory shared with the worker whose used chunks are set, and no
// timer. The worker here runs set-worker.ts's handler in-process over an in-memory OPFS (test/fake-opfs.ts), through
// structured clones as postMessage does; the sets are test/fixtures/kwpset's.
//
//   node --test web/test/android-set-restore.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeKwpset, memorySink, readKwpset } from "../../js/core/kwpset.ts";
import { PAGE, sentSnapshot, snapshotTransfer, type KernelSnapshot } from "../../js/core/snapshot.ts";
import { ZstdDecoder } from "../../js/core/zstd.ts";
import { switchTemp, type SetPlan } from "../src/android-sets.ts";
import { SetRestorer } from "../src/android-set-restore.ts";
import { SetDecodeError } from "../src/set-decode.ts";
import { opfsTemps, setJobs, type SetJob, type SetReply } from "../src/set-worker.ts";
import { fileNameOf, type StoreItem } from "../src/wasmdroid-store.ts";
import { fakeOpfs } from "./fake-opfs.ts";

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../test/fixtures/kwpset/${name}`, import.meta.url)));
const blob = (b: Uint8Array) => new Blob([b as Uint8Array<ArrayBuffer>]);
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

let decoder: Promise<ZstdDecoder> | undefined;
const zstd = () => (decoder ??= ZstdDecoder.create());

const A = fixture("a.full.kwpset"), B = fixture("b.full.kwpset"), AB = fixture("a-b.kwpset");
const item = (key: string, b: Uint8Array): StoreItem => ({ key, url: `https://wasmdroid.test/lineage/v9/${key}.kwpset`, bytes: b.length, sha256: sha256(b) });

/** What set `name` decodes to (its full file through js/core/kwpset.ts), and its page count. */
async function decoded(name: "a" | "b") {
	const z = await zstd(), file = blob(name === "a" ? A : B);
	const f = await readKwpset(file, z);
	const memory = new Uint8Array(f.head.snapshot.memoryBytes as number), gpu = new Uint8Array((f.head.snapshot.gpuBytes as number | undefined) ?? 0);
	const sink = memorySink(f, memory, gpu);
	await decodeKwpset(f, file, { zstd: z, sink });
	return { memory, gpu, used: sink.used(), pages: f.head.pages };
}

/** A switch from set a (held) to set b: the diff a-b, rebuilt from a in its temporary file. */
async function diffPlan(): Promise<SetPlan & { kind: "diff" }> {
	return { kind: "diff", set: item("diff-1080-4-1080-8", AB), base: { ...item("full-1080-4", A), pages: (await decoded("a")).pages }, data: item("data-1080-8", new Uint8Array(1)), temp: switchTemp(item("full-1080-8", B)) };
}

const fullPlan = (): SetPlan => ({ kind: "full", set: item("full-1080-4", A), data: item("data-1080-4", new Uint8Array(1)) });

/** A worker that runs set-worker.ts's handler in this thread. */
class FakeWorker {
	onmessage: ((e: { data: SetReply }) => void) | null = null;
	onerror: ((e: unknown) => void) | null = null;
	onmessageerror: ((e: unknown) => void) | null = null;
	terminated = false;
	readonly #env: Env;
	/** Each job's op, by id, for the log. */
	readonly #ops = new Map<number, string>();
	readonly #take: (job: SetJob) => void;

	constructor(env: Env) {
		this.#env = env;
		this.#take = setJobs({
			folder: (dir) => opfsTemps(dir, env.opfs.root),
			zstd,
			reply: (r, transfer) => {
				if (this.terminated) return;
				env.log.push(`reply ${this.#ops.get(r.id)} ${r.ok ? "ok" : r.kind}`);
				this.onmessage?.({ data: structuredClone(r, { transfer }) });
			},
		});
	}

	postMessage(msg: SetJob): void {
		assert.ok(!this.terminated, "a message to an ended worker");
		const job = structuredClone(msg);
		this.#env.posted.push(job);
		this.#env.log.push(`post ${job.op}`);
		if (job.op !== "abort") this.#ops.set(job.id, job.op);
		this.#take(job);
		this.#env.onJob?.(job);
	}

	terminate(): void {
		this.terminated = true;
	}
}

interface Env { opfs: ReturnType<typeof fakeOpfs>; posted: SetJob[]; log: string[]; workers: FakeWorker[]; onJob?: (job: SetJob) => void }

/** A SetRestorer on in-process workers over store folder `dir` (17's by default), what they were sent, and its status lines. */
function restorer(file: (item: StoreItem) => Promise<Blob | null> = async () => assert.fail("no stored file asked for"), dir = "wasmdroid") {
	const env: Env = { opfs: fakeOpfs(), posted: [], log: [], workers: [] };
	const lines: string[] = [];
	const r = new SetRestorer({
		worker: () => {
			const w = new FakeWorker(env);
			env.workers.push(w);
			return w as unknown as Worker;
		},
		say: (line) => lines.push(line),
		file,
		dir,
	});
	const stored = () => [...((env.opfs.tree.get(dir) as Map<string, Uint8Array> | undefined)?.keys() ?? [])];
	return { r, env, lines, stored };
}

const ops = (env: Env) => env.posted.map((j) => j.op);

function assertIs(got: KernelSnapshot, want: Awaited<ReturnType<typeof decoded>>, name: string): void {
	assert.ok(same(got.memory, want.memory), `${name}: memory`);
	assert.ok(got.gpu && same(got.gpu, want.gpu), `${name}: GPU state`);
	assert.deepEqual((sentSnapshot(got) as { usedChunks?: Uint8Array }).usedChunks, want.used, `${name}: used chunks`);
}

const isKind = (kind: SetDecodeError["kind"]) => (e: unknown) => {
	assert.ok(e instanceof SetDecodeError, `not a SetDecodeError: ${String(e)}`);
	assert.equal(e.kind, kind, e.message);
	return true;
};

test("a restore during its rebuild waits for it: one rebuild in all", async () => {
	const { r, env, lines, stored } = restorer(), plan = await diffPlan(), temp = fileNameOf(plan.temp), signal = new AbortController().signal;
	const rebuilt = r.rebuild(blob(A), temp, signal);
	const again = r.rebuild(blob(A), temp, signal);
	const restored = r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal });
	assert.ok(!env.log.some((l) => l.startsWith("reply")), "the restore came while the rebuild ran");
	const snap = await restored;
	assert.deepEqual(await rebuilt, await again);
	assert.equal((await rebuilt).pages, plan.base.pages);
	assertIs(snap, await decoded("b"), "b");
	assert.deepEqual(ops(env), ["rebuild", "restore"], "one rebuild in all");
	assert.ok(env.log.indexOf("reply rebuild ok") < env.log.indexOf("post restore"), "the restore waited for the rebuild");
	const job = env.posted[1] as Extract<SetJob, { op: "restore" }>;
	assert.equal(job.temp, temp);
	assert.equal(job.fromSha256, plan.base.sha256);
	assert.deepEqual(stored(), [], "the worker removed the temporary file the restore read");
	assert.equal(env.workers.length, 1);
	assert.ok(env.workers[0]!.terminated, "the worker ends with the restore");
	assert.ok(lines.length > 0);
});

test("a restore with no rebuild yet starts one", async () => {
	const plan = await diffPlan(), asked: StoreItem[] = [];
	const { r, env, stored } = restorer(async (i) => (asked.push(i), i.sha256 === plan.base.sha256 ? blob(A) : null));
	const snap = await r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal: new AbortController().signal });
	assertIs(snap, await decoded("b"), "b");
	assert.deepEqual(asked, [plan.base], "the base is the store's file");
	assert.deepEqual(ops(env), ["rebuild", "restore"]);
	assert.deepEqual(stored(), []);

	// A base the store no longer holds is refused (storage) before any job.
	const lost = restorer(async () => null);
	await assert.rejects(lost.r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal: new AbortController().signal }), isKind("storage"));
	assert.deepEqual(lost.env.posted, []);
});

test("the memory is shared under 2 GiB too (snapshotTransfer gives []) and its used chunks are set", async () => {
	const { r, env, stored } = restorer();
	const snap = await r.restore({ set: blob(A), plan: fullPlan(), memoryBytes: 16 << 20, signal: new AbortController().signal });
	assert.ok(snap.memory.buffer instanceof SharedArrayBuffer);
	assert.equal(snap.memory.byteLength, 16 << 20);
	assert.deepEqual(snapshotTransfer(snap.memory), []);
	assertIs(snap, await decoded("a"), "a");
	const job = env.posted[0] as Extract<SetJob, { op: "restore" }>;
	assert.deepEqual([job.op, job.temp, job.fromSha256], ["restore", null, null]);
	// The job's memory was cloned as postMessage clones it: shared, so the worker's writes are the page's (assertIs).
	assert.ok(job.memory instanceof SharedArrayBuffer);
	assert.deepEqual(stored(), []);
	assert.ok(env.workers[0]!.terminated);
});

test("no setTimeout is scheduled by a rebuild or a restore", async () => {
	const { setTimeout: st, setInterval: si } = globalThis;
	const timers: string[] = [];
	globalThis.setTimeout = ((...a: Parameters<typeof st>) => (timers.push("setTimeout"), st(...a))) as typeof st;
	globalThis.setInterval = ((...a: Parameters<typeof si>) => (timers.push("setInterval"), si(...a))) as typeof si;
	try {
		const { r } = restorer(), plan = await diffPlan(), signal = new AbortController().signal;
		await r.rebuild(blob(A), fileNameOf(plan.temp), signal);
		await r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal });
		await r.restore({ set: blob(A), plan: fullPlan(), memoryBytes: 16 << 20, signal });
	} finally {
		globalThis.setTimeout = st;
		globalThis.setInterval = si;
	}
	assert.deepEqual(timers, []);
});

test("a failed rebuild rejects with its kind, its temporary file goes, and the next rebuild of it starts again", async () => {
	const { r, env, stored } = restorer(), plan = await diffPlan(), temp = fileNameOf(plan.temp), signal = new AbortController().signal;
	const bad = A.slice(), f = await readKwpset(blob(A), await zstd());
	bad[f.bodyAt + 32 + 64]! ^= 0x40;
	// A restore waiting for it gets its failure, and asks the worker for nothing.
	const failing = r.rebuild(blob(bad), temp, signal);
	await assert.rejects(r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal }), isKind("data"));
	await assert.rejects(failing, isKind("data"));
	assert.deepEqual(stored(), [], "a failed rebuild leaves no file");
	assert.deepEqual(ops(env), ["rebuild"]);
	const ok = await r.rebuild(blob(A), temp, signal);
	assert.equal(ok.pages, plan.base.pages);
	assert.deepEqual(stored(), [temp]);
	assert.equal((env.opfs.tree.get("wasmdroid") as Map<string, Uint8Array>).get(temp)!.length, plan.base.pages * PAGE);
	assert.deepEqual(ops(env), ["rebuild", "rebuild"]);
});

test("a rebuild stopped by its signal rejects aborted, and the worker removes its temporary file", async () => {
	const { r, env, stored } = restorer(), plan = await diffPlan(), temp = fileNameOf(plan.temp), stop = new AbortController();
	env.onJob = (job) => {
		if (job.op === "rebuild") stop.abort();
	};
	await assert.rejects(r.rebuild(blob(A), temp, stop.signal), isKind("aborted"));
	assert.deepEqual(ops(env), ["rebuild", "abort"]);
	assert.ok(env.log.includes("reply rebuild aborted"), "the worker answered the stopped job");
	assert.deepEqual(stored(), []);
	env.onJob = undefined;
	// A stopped rebuild is not one to wait for: the next asks the worker again.
	assert.equal((await r.rebuild(blob(A), temp, new AbortController().signal)).pages, plan.base.pages);
	// An already stopped signal posts nothing.
	await assert.rejects(r.rebuild(blob(A), "switch-other.bin", AbortSignal.abort()), isKind("aborted"));
	assert.deepEqual(ops(env), ["rebuild", "abort", "rebuild"]);

	// One asked for while a stopped one still unwinds is not that one: it runs once the stopped one has ended.
	const first = new AbortController(), other = "switch-again.bin";
	let second: Promise<{ pages: number }> | undefined;
	env.onJob = (job) => {
		if (job.op !== "rebuild") return;
		env.onJob = undefined;
		first.abort();
		second = r.rebuild(blob(A), other, new AbortController().signal);
	};
	await assert.rejects(r.rebuild(blob(A), other, first.signal), isKind("aborted"));
	assert.equal((await second!).pages, plan.base.pages);
	assert.deepEqual(ops(env).slice(3), ["rebuild", "abort", "rebuild"]);
	assert.deepEqual(stored().sort(), [other, temp].sort());
});

test("drop removes a rebuilt temporary file, and a later restore of its plan rebuilds it", async () => {
	const plan = await diffPlan(), temp = fileNameOf(plan.temp), signal = new AbortController().signal;
	const { r, env, stored } = restorer(async () => blob(A));
	await r.rebuild(blob(A), temp, signal);
	assert.deepEqual(stored(), [temp]);
	await r.drop(temp);
	assert.deepEqual(stored(), []);
	await r.drop(temp); // quiet when there is none
	const snap = await r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal });
	assertIs(snap, await decoded("b"), "b");
	assert.deepEqual(ops(env), ["rebuild", "drop", "drop", "rebuild", "restore"]);

	// A drop while its rebuild runs stops that rebuild first.
	let dropped: Promise<void> | undefined;
	env.onJob = (job) => {
		if (job.op !== "rebuild") return;
		env.onJob = undefined;
		dropped = r.drop(temp);
	};
	await assert.rejects(r.rebuild(blob(A), temp, signal), isKind("aborted"));
	await dropped;
	assert.deepEqual(ops(env).slice(5), ["rebuild", "abort", "drop"]);
	assert.deepEqual(stored(), []);
});

test("a 16 switch temp goes into wasmdroid-16", async () => {
	const { r, env, stored } = restorer(undefined, "wasmdroid-16"), plan = await diffPlan(), temp = fileNameOf(plan.temp), signal = new AbortController().signal;
	await r.rebuild(blob(A), temp, signal);
	assert.deepEqual(stored(), [temp]);
	assert.equal(env.opfs.tree.has("wasmdroid"), false, "17's store folder is not touched");
	assertIs(await r.restore({ set: blob(AB), plan, memoryBytes: 16 << 20, signal }), await decoded("b"), "b");
	assert.deepEqual(env.posted.map((j) => [j.op, "dir" in j ? j.dir : null]), [["rebuild", "wasmdroid-16"], ["restore", "wasmdroid-16"]]);
	assert.deepEqual(stored(), [], "the restore's read removed it");
	await r.drop(temp);
	assert.deepEqual(env.posted.at(-1), { op: "drop", id: 3, dir: "wasmdroid-16", temp });
	assert.equal(env.opfs.tree.has("wasmdroid"), false);
});
