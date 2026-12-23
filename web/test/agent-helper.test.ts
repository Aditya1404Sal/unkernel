// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the ui helper's page side (src/agent-helper.ts) against a fake machine whose spawn gives a scripted
// kw-ui: the dex's write and check, one process for many calls, the line protocol's order and pieces, aborts, the idle
// stop on a fake clock, stop()'s KILL and its check, a process that ends, the text's base64, the apps request; and
// UI_GONE_SH under this machine's sh with stand-in programs.
//
//   node --test web/test/agent-helper.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { PtyEnd } from "../../js/core/tty.ts";
import { parseTree } from "../src/agent-tree.ts";
import { ANDROID_ENV_SH } from "../src/android-device.ts";
import { UI_GONE_SH, UI_PROCESS, UI_START_SH, kwUiDex, uiHelper } from "../src/agent-helper.ts";
import { fakeClock } from "./fake-clock.ts";

const enc = new TextEncoder(), dec = new TextDecoder();
/** After every microtask, stream read and digest that is due. */
async function until(what: string, ok: () => boolean) {
	for (let i = 0; i < 2000 && !ok(); i++) await new Promise<void>((r) => setImmediate(r));
	assert.ok(ok(), `never: ${what}`);
}
const settle = async () => { for (let i = 0; i < 50; i++) await new Promise<void>((r) => setImmediate(r)); };
const DEX = enc.encode("dex\n035\0 made-up helper bytes");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const treeLine = (gen: number) => JSON.stringify({ gen, w: 1080, h: 1920, pkg: "org.example.notes", nodes: [{ d: 0, o: 0, c: "android.widget.FrameLayout", b: [0, 0, 1080, 1920], f: 258 }] });
const signal = () => new AbortController().signal;


/** A scripted kw-ui: stdin's lines recorded and handed to `answer`, stdout pushed by the test, its end by the test or a KILL. */
function fakeProc(o: { answer?: (p: FakeProc, line: string) => void; exitOnEof: boolean; ready: boolean }) {
	let out!: ReadableStreamDefaultController<Uint8Array>, settle!: (e: PtyEnd) => void, done = false, part = "";
	const p = {
		pid: 4242, exitCode: null, version: 1, features: 0,
		lines: [] as string[], kills: [] as string[], stdinClosed: false, alive: true, stderrCancelled: false,
		stdout: new ReadableStream<Uint8Array>({ start: (c) => void (out = c) }),
		stderr: new ReadableStream<Uint8Array>({ cancel: () => void (p.stderrCancelled = true) }),
		stdin: new WritableStream<Uint8Array | string>({
			write: (c) => {
				part += typeof c === "string" ? c : dec.decode(c);
				for (let i; (i = part.indexOf("\n")) >= 0; ) {
					const line = part.slice(0, i);
					part = part.slice(i + 1);
					p.lines.push(line);
					o.answer?.(p, line);
				}
			},
			close: () => { p.stdinClosed = true; if (o.exitOnEof) p.end({ type: "exit", code: 0 }); },
		}),
		ended: new Promise<PtyEnd>((r) => (settle = r)),
		push: (t: string) => { if (!done) out.enqueue(enc.encode(t)); },
		end: (e: PtyEnd) => { if (done) return; done = true; p.alive = false; out.close(); settle(e); },
		kill: (sig = "SIGTERM") => { p.kills.push(sig); if (/KILL$/.test(sig)) p.end({ type: "signal", signal: 9, coreDumped: false }); },
		async close() { p.end({ type: "closed" }); },
		async [Symbol.asyncDispose]() {},
	};
	if (o.ready) p.push('{"ready":true}\n');
	return p;
}
type FakeProc = ReturnType<typeof fakeProc>;

/**
 * A fake machine: exec answers the dex's write with the sha256 of its input (or `phoneSha`) and UI_GONE_SH with exit 0
 * when no process lives and `stuck` is false; spawn gives a fakeProc that answers `tree` with treeLine at once unless
 * `answer` is set. Every exec and spawn is recorded.
 */
function fakeVm(o: { answer?: (p: FakeProc, line: string) => void; exitOnEof?: boolean; phoneSha?: string; stuck?: boolean } = {}) {
	const h = {
		execs: [] as Array<{ script: string; input?: Uint8Array | string; user: unknown }>,
		spawns: [] as Array<{ file: string; args: readonly string[]; opts: Record<string, unknown> }>,
		procs: [] as FakeProc[], stuck: o.stuck ?? false, gen: 0,
		get proc() { return h.procs.at(-1)!; },
		get writes() { return h.execs.filter((e) => e.input !== undefined); },
		get goneChecks() { return h.execs.filter((e) => e.script === UI_GONE_SH).length; },
		vm: null as unknown as KernelHandle,
	};
	const answer = o.answer ?? ((p: FakeProc, line: string) => { if (line === "tree") p.push(`${treeLine(++h.gen)}\n`); });
	h.vm = {
		async exec(_file: string, args: string[], opts: { input?: Uint8Array | string; user?: unknown }) {
			const script = args[1]!;
			h.execs.push({ script, input: opts.input, user: opts.user });
			if (script === UI_GONE_SH) {
				const gone = !h.stuck && !h.procs.some((p) => p.alive);
				return { stdout: "", stderr: gone ? "" : "the ui helper is still there\n", exitCode: gone ? 0 : 1, signal: null };
			}
			const bytes = opts.input instanceof Uint8Array ? opts.input : enc.encode(opts.input ?? "");
			return { stdout: `${o.phoneSha ?? sha(bytes)}  /data/local/tmp/kw/ui.dex\n`, stderr: "", exitCode: 0, signal: null };
		},
		async spawn(file: string, args: readonly string[], opts: Record<string, unknown>) {
			h.spawns.push({ file, args, opts });
			const p = fakeProc({ answer, exitOnEof: o.exitOnEof ?? true, ready: true });
			h.procs.push(p);
			return p;
		},
	} as unknown as KernelHandle;
	return h;
}

function helper(h: ReturnType<typeof fakeVm>, c = fakeClock()) {
	let dexCalls = 0;
	const ui = uiHelper(h.vm, { dex: async () => { dexCalls++; return DEX; }, clock: c.clock });
	return { ui, c, dexCalls: () => dexCalls };
}

test("helper: the first tree call writes the dex, checks its sha256 in the phone and starts one kw-ui", async () => {
	const h = fakeVm();
	const { ui, dexCalls } = helper(h);
	assert.equal(ui.running, false);
	assert.equal(await ui.tree(signal()), treeLine(1));
	assert.equal(h.writes.length, 1);
	assert.deepEqual(h.writes[0]!.input, DEX);
	assert.match(h.writes[0]!.script, /^cat > \/data\/local\/tmp\/kw\/ui\.dex && sha256sum \/data\/local\/tmp\/kw\/ui\.dex$/);
	assert.equal(h.spawns.length, 1);
	assert.equal(ui.running, true);
	assert.equal(await ui.tree(signal()), treeLine(2));
	assert.deepEqual([h.writes.length, h.spawns.length, dexCalls()], [1, 1, 1]);
	assert.deepEqual(h.proc.lines, ["tree", "tree"]);
	assert.equal(h.proc.stderrCancelled, true);

	// The phone holds other bytes: nothing starts.
	const bad = fakeVm({ phoneSha: "0".repeat(64) });
	await assert.rejects(helper(bad).ui.tree(signal()), /dex/);
	assert.equal(bad.spawns.length, 0);
});

test("helper: UI_START_SH starts with ANDROID_ENV_SH and sets EXTERNAL_STORAGE=/sdcard, and the spawn is user 0", async () => {
	assert.equal(UI_PROCESS, "kw-ui");
	assert.ok(UI_START_SH.startsWith(`${ANDROID_ENV_SH}; `));
	assert.equal(UI_START_SH.slice(ANDROID_ENV_SH.length), "; export EXTERNAL_STORAGE=/sdcard; CLASSPATH=/data/local/tmp/kw/ui.dex exec app_process / --nice-name=kw-ui KwUi");
	const h = fakeVm();
	await helper(h).ui.tree(signal());
	assert.deepEqual(h.spawns, [{ file: "sh", args: ["-c", UI_START_SH], opts: { pty: false, user: 0 } }]);
	assert.equal(h.writes[0]!.user, 0);
	const r = spawnSync("/bin/sh", ["-n", "-c", UI_START_SH], { encoding: "utf8" });
	assert.equal(r.status, 0, r.stderr);
});

test("helper: UI_GONE_SH passes only with no kw-ui and no Ui Automation line, else it says one fixed line", () => {
	const bin = mkdtempSync(join(tmpdir(), "kw-ui-gone-"));
	try {
		writeFileSync(join(bin, "pidof"), '#!/bin/sh\n[ "$1" = kw-ui ] && [ -n "$HELPER" ] && echo 4242\n[ "$1" = kw-ui ] && [ -n "$HELPER" ]\n');
		writeFileSync(join(bin, "dumpsys"), '#!/bin/sh\n[ "$1" = accessibility ] || exit 2\necho "ACCESSIBILITY MANAGER (dumpsys accessibility)"\n[ -n "$CLIENT" ] && echo "  Ui Automation[eventTypes=TYPE_VIEW_CLICKED, notificationTimeout=0]"\necho "  Active Window Id -1"\n');
		for (const f of ["pidof", "dumpsys"]) chmodSync(join(bin, f), 0o755);
		const run = (env: Record<string, string>) => spawnSync("/bin/sh", ["-c", UI_GONE_SH], { encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin`, ...env } });
		const gone = run({});
		assert.deepEqual([gone.status, gone.stdout, gone.stderr], [0, "", ""]);
		const lines = [run({ HELPER: "1" }), run({ CLIENT: "1" }), run({ HELPER: "1", CLIENT: "1" })].map((r) => [r.status, r.stdout, r.stderr]);
		assert.deepEqual(lines, Array(3).fill([1, "", "the ui helper is still there\n"]));
	} finally {
		rmSync(bin, { recursive: true, force: true });
	}
});

test("helper: each node carries its window's place, 0 for the top window", async () => {
	// The active app is sent first; a panel drawn above it (not active) comes next, and its place is 0.
	const line = JSON.stringify({ gen: 1, w: 1080, h: 1920, pkg: "org.example.notes", nodes: [
		{ d: 0, o: 1, c: "android.widget.FrameLayout", b: [0, 0, 1080, 1920], f: 258 },
		{ d: 1, o: 1, c: "android.widget.LinearLayout", b: [0, 200, 1080, 1920], f: 258 },
		{ d: 2, o: 1, c: "android.widget.Button", t: "Send", b: [100, 1500, 500, 1600], f: 259 },
		{ d: 0, o: 0, c: "android.widget.FrameLayout", b: [780, 400, 1080, 1400], f: 258 },
		{ d: 1, o: 0, c: "android.widget.SeekBar", e: "Level", b: [800, 420, 1060, 1380], f: 323 },
	] });
	const h = fakeVm({ answer: (p, l) => { if (l === "tree") p.push(`${line}\n`); } });
	const got = await helper(h).ui.tree(signal());
	assert.equal(got, line);
	const nodes = JSON.parse(got).nodes as Array<{ d: number; o: number }>;
	assert.deepEqual(nodes.map((n) => n.o), [1, 1, 1, 0, 0]);
	// A window's nodes share its place, which changes only at a window's root; the places are 0, 1, … once each.
	const places = nodes.filter((n, i) => i === 0 || n.o !== nodes[i - 1]!.o);
	nodes.forEach((n, i) => { if (i > 0 && n.o !== nodes[i - 1]!.o) assert.equal(n.d, 0); });
	assert.deepEqual(places.map((n) => n.o).sort(), [0, 1]);
	assert.equal(parseTree(got).nodes.filter((n) => n.parent < 0).length, 2);
});

test("helper: answers go to their calls in order, also when a line comes in three pieces", async () => {
	const h = fakeVm({ answer: () => {} });
	const { ui } = helper(h);
	const a = ui.tree(signal());
	await until("the first request", () => h.proc?.lines.length === 1);
	const b = ui.setText(1, 0, "Abc", signal());
	const c = ui.apps(true, signal());
	await until("three requests", () => h.proc.lines.length === 3);
	const all = `${treeLine(1)}\n{"ok":false,"why":"stale"}\n{"apps":[]}\n`;
	for (const part of [all.slice(0, 7), all.slice(7, treeLine(1).length + 9), all.slice(treeLine(1).length + 9)]) {
		h.proc.push(part);
		await settle();
	}
	assert.deepEqual(await Promise.all([a, b, c]), [treeLine(1), "stale", []]);
});

test("helper: an aborted call's late answer is dropped, and the next call gets its own", async () => {
	const h = fakeVm({ answer: () => {} });
	const { ui } = helper(h);
	const ac = new AbortController(), why = new Error("the call's time is up");
	const first = ui.tree(ac.signal);
	await until("the first request", () => h.proc?.lines.length === 1);
	ac.abort(why);
	await assert.rejects(first, (e) => e === why);
	const next = ui.tree(signal());
	await until("the second request", () => h.proc.lines.length === 2);
	h.proc.push(`${treeLine(1)}\n`);
	await settle();
	h.proc.push(`${treeLine(2)}\n`);
	assert.equal(await next, treeLine(2));
	await assert.rejects(ui.tree(AbortSignal.abort(why)), (e) => e === why);
	assert.equal(h.proc.lines.length, 2);
});

test("helper: 60 s after the last call the process is stopped, and the next call starts it again", async () => {
	const h = fakeVm();
	const { ui, c, dexCalls } = helper(h);
	await ui.tree(signal());
	await c.advance(30_000);
	await ui.tree(signal());
	await c.advance(59_999);
	assert.deepEqual([ui.running, h.proc.stdinClosed], [true, false]);
	await c.advance(1);
	await until("stopped", () => !ui.running && h.goneChecks === 1);
	assert.equal(h.proc.stdinClosed, true);
	assert.deepEqual(h.proc.kills, []);
	assert.equal(await ui.tree(signal()), treeLine(3));
	assert.deepEqual([h.spawns.length, h.writes.length, dexCalls(), ui.running], [2, 2, 1, true]);
});

test("helper: stop() closes stdin, sends KILL after 2 s, and rejects when UI_GONE_SH fails after 5 s", async () => {
	const h = fakeVm({ exitOnEof: false, stuck: true });
	const { ui, c } = helper(h);
	await ui.tree(signal());
	let killedAt = -1, result: unknown = null;
	const stopped = ui.stop().then(() => (result = "resolved"), (e: Error) => (result = e));
	await until("stdin closed", () => h.proc.stdinClosed);
	await c.advance(1999);
	assert.deepEqual(h.proc.kills, []);
	await c.advance(1);
	if (h.proc.kills.length) killedAt = c.now;
	assert.deepEqual([h.proc.kills, killedAt], [["KILL"], 2000]);
	await c.advance(2999);
	assert.equal(result, null);
	await c.advance(1);
	await stopped;
	assert.match(String(result), /did not stop/);
	assert.ok(h.goneChecks >= 2);

	// The same with the phone's check passing at once: stop() resolves, and nothing runs.
	const ok = fakeVm({ exitOnEof: false });
	const two = helper(ok);
	await two.ui.tree(signal());
	const done = two.ui.stop();
	await until("stdin closed", () => ok.proc.stdinClosed);
	await two.c.advance(2000);
	await done;
	assert.deepEqual([two.ui.running, ok.proc.kills, ok.goneChecks], [false, ["KILL"], 1]);
	await two.ui.stop();
	assert.equal(ok.goneChecks, 1);
});

test("helper: a spawn that never answers fails the call after 30 s, stop() does not wait for it, and a late process is killed", async () => {
	const h = fakeVm();
	let late!: (p: FakeProc) => void;
	(h.vm as unknown as { spawn: unknown }).spawn = (file: string, args: readonly string[], opts: Record<string, unknown>) => {
		h.spawns.push({ file, args, opts });
		return new Promise<FakeProc>((r) => (late = r));
	};
	const { ui, c } = helper(h);
	let err: unknown = null;
	ui.tree(signal()).catch((e: unknown) => (err = e));
	await until("the spawn", () => h.spawns.length === 1);
	await c.advance(29_999);
	assert.equal(err, null);
	await c.advance(1);
	assert.match(String(err), /did not start/);
	let stopped = false;
	void ui.stop().then(() => (stopped = true));
	await c.advance(10);
	assert.ok(stopped, "a Save would not wait for the spawn");
	const p = fakeProc({ exitOnEof: true, ready: true });
	late(p);
	await until("the late process killed", () => p.kills.length > 0);
	assert.deepEqual(p.kills, ["KILL"]);
});

test('helper: a process that ends in mid call rejects with "ended"', async () => {
	const h = fakeVm({ answer: () => {} });
	const { ui } = helper(h);
	const call = ui.tree(signal());
	await until("the request", () => h.proc?.lines.length === 1);
	h.proc.end({ type: "signal", signal: 9, coreDumped: false });
	await assert.rejects(call, /ended/);
	assert.equal(ui.running, false);
	const again = ui.tree(signal());
	await until("a new process", () => h.procs.length === 2 && h.proc.lines.length === 1);
	h.proc.push(`${treeLine(1)}\n`);
	assert.equal(await again, treeLine(1));
});

test("helper: a text with quotes, a newline and emoji arrives as its base64", async () => {
	const text = 'say "hi" \'there\'\nnow 👋🏽 $(reboot); -n';
	const answers = ['{"ok":true}', '{"ok":false,"why":"stale"}', '{"ok":false,"why":"refused"}'];
	const h = fakeVm({ answer: (p, line) => { if (line.startsWith("settext ")) p.push(`${answers.shift()}\n`); } });
	const { ui } = helper(h);
	assert.equal(await ui.setText(7, 12, text, signal()), "set");
	const [word, gen, index, b64, ...rest] = h.proc.lines[0]!.split(" ");
	assert.deepEqual([word, gen, index, rest], ["settext", "7", "12", []]);
	assert.match(b64!, /^[A-Za-z0-9+/]+=*$/);
	assert.equal(Buffer.from(b64!, "base64").toString("utf8"), text);
	assert.equal(await ui.setText(7, 12, "", signal()), "stale");
	assert.equal(h.proc.lines[1], "settext 7 12 ");
	assert.equal(await ui.setText(7, 3, "x", signal()), "refused");
	assert.equal(h.proc.lines.length, 3);
});

test("helper: apps sends 1 for the person's own apps and gives package, label and version", async () => {
	const h = fakeVm({ answer: (p, line) => {
		if (line === "apps 1") p.push('{"apps":[{"p":"org.example.notes","l":"Notes \\"Pro\\"","v":"2.1"},{"p":"org.example.maps","l":"Maps","v":""}]}\n');
		if (line === "apps 0") p.push('{"apps":[{"p":"android","l":"Android System","v":"17"}]}\n');
	} });
	const { ui } = helper(h);
	assert.deepEqual(await ui.apps(true, signal()), [
		{ package: "org.example.notes", label: 'Notes "Pro"', version: "2.1" },
		{ package: "org.example.maps", label: "Maps", version: "" },
	]);
	assert.deepEqual(await ui.apps(false, signal()), [{ package: "android", label: "Android System", version: "17" }]);
	assert.deepEqual(h.proc.lines, ["apps 1", "apps 0"]);
});

test("helper: kw-ui-dex.ts is reached only through import(), and kwUiDex() gives a dex", async () => {
	const src = new URL("../src/", import.meta.url);
	const users = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && readFileSync(new URL(f, src), "utf8").includes("kw-ui-dex"));
	assert.deepEqual(users, ["agent-helper.ts"]);
	const own = readFileSync(new URL("agent-helper.ts", src), "utf8");
	assert.deepEqual(own.match(/.*kw-ui-dex.*/g)?.filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)), ['\tconst { KW_UI_B64 } = await import("./kw-ui-dex.ts");']);
	assert.equal(dec.decode((await kwUiDex()).subarray(0, 4)), "dex\n");
});
