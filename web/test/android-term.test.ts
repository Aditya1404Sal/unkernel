// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the root terminal (src/android-term.ts) without a DOM or a kernel: zygote64's environment as the
// shell gets it (parseEnviron, shellEnv), the line console's loop (LINE_SH, run under this machine's sh, and
// lineCommand), its output parser (ConsoleFeed: lines, the marker that ends a command, escapes, the caps), the key
// bar's bytes (ctrlOf, termKeySeq), the on-screen keyboard's height (keyboardInset), and the session (termSession)
// against a fake machine: how a shell opens in each shape, its commands and Stop, its ends (the page's, the shell's
// own, the machine's), its failures, and what it records (runs, status lines: never a typed line or output). Also, from
// the sources as text: only android-wterm.ts imports wterm, and the page reaches it only through import().
//
//   node --test web/test/android-term.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { KernelHandle } from "../../js/core/instance.ts";
import { PtyError, type PtyEnd } from "../../js/core/tty.ts";
import { ZYGOTE_SH } from "../src/android-manifest.ts";
import {
	ConsoleFeed, END_SH, ENV_MAX, ENV_SH, LINE_SH, STOP_SH, ctrlOf, keyboardInset, lineCommand, parseEnviron, shellEnv, termKeySeq, termSession,
	type TermSink,
} from "../src/android-term.ts";
import { TERM_NONE, androidUi, hideTerm, setLayout, setTermApi, showTerm, termShown, termStartNeeded, termView, uiBottom, uiTerm, type TermUi } from "../src/android-ui.ts";
import { TERM_NEW_LABEL, TERM_NO_ANDROID_ENV, TERM_NO_SERVER, TERM_STOPPED, termEndText, termFailed } from "../src/wasmdroid-text.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTsx } from "./load-tsx.ts";

test("parseEnviron: NUL-separated pairs, the first = splits, junk skipped", () => {
	assert.deepEqual(parseEnviron("PATH=/system/bin\0A=x=y\0noeq\0=v\0\0"), { PATH: "/system/bin", A: "x=y" });
});

test("shellEnv: zygote64's environment without init's fds, then root's, and each shape's own", () => {
	const z = { PATH: "/product/bin:/system/bin", BOOTCLASSPATH: "/apex/a.jar:/apex/b.jar", ANDROID_ROOT: "/system", ANDROID_SOCKET_zygote: "9", ANDROID_FILE__dev_x: "4", HOME: "/x", "bad-key": "1" };
	const p = shellEnv(z, "pty");
	assert.equal(p.android, true);
	assert.deepEqual([p.env.PATH, p.env.BOOTCLASSPATH, p.env.ANDROID_ROOT], [z.PATH, z.BOOTCLASSPATH, "/system"]);
	for (const k of ["ANDROID_SOCKET_zygote", "ANDROID_FILE__dev_x", "bad-key", "TERM"]) assert.equal(p.env[k], undefined, k);
	assert.deepEqual([p.env.HOME, p.env.USER, p.env.LOGNAME, p.env.SHELL, p.env.HOSTNAME, p.env.HISTFILE, p.env.ENV, p.env.PS1],
		["/", "root", "root", "/system/bin/sh", "wasmdroid", "", "/dev/null", "root@wasmdroid:${PWD:-?} # "]);
	const l = shellEnv(z, "line");
	assert.deepEqual([l.env.TERM, l.env.PS1, l.env.ENV], ["dumb", undefined, undefined]);
	assert.equal(shellEnv(null, "line").android, false);
	assert.equal(shellEnv(null, "line").env.PATH, undefined, "kwtty's PATH stays");
	assert.equal(shellEnv({ BIG: "x".repeat(ENV_MAX) }, "pty").android, false);
	// A TERM of zygote64's never replaces the pty's (the spawn's `term`) or the console's dumb one.
	assert.deepEqual([shellEnv({ TERM: "linux" }, "pty").env.TERM, shellEnv({ TERM: "linux" }, "line").env.TERM], [undefined, "dumb"]);
});

test("LINE_SH under this machine's sh: output, the marker's status and folder, cd kept, a typo and cat survived, exit ends it", (t) => {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "line-sh-")));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const lines = [["a.1", "echo hi"], ["a.2", `cd ${dir} && pwd`], ["a.3", "false"], ["a.4", 'echo "abc'], ["a.5", "cat; echo after"], ["a.6", "echo 'two  spaces'"], ["a.7", "exit 3"], ["a.8", "echo never"]];
	const r = spawnSync("/bin/sh", ["-c", LINE_SH, "/bin/sh"], { input: lines.map(([id, l]) => lineCommand(id!, l!)).join(""), cwd: "/", encoding: "utf8" });
	const ends = [...r.stdout.matchAll(/\x1e(\S+) (\d+) ([^\x1e]*)\x1e\n/g)].map((m) => [m[1], Number(m[2]), m[3]]);
	assert.deepEqual(ends.map((e) => e[0]), ["a.1", "a.2", "a.3", "a.4", "a.5", "a.6"]);
	assert.deepEqual([ends[0], ends[1], ends[4]], [["a.1", 0, "/"], ["a.2", 0, dir], ["a.5", 0, dir]]);
	assert.equal(ends[2]![1], 1);
	assert.ok(ends[3]![1] !== 0 && ends[3]![2] === dir, "the typo: an error, the same folder, the loop goes on");
	for (const s of ["hi\n\x1ea.1 ", `${dir}\n\x1ea.2 `, "after\n\x1ea.5 ", "two  spaces\n\x1ea.6 "]) assert.ok(r.stdout.includes(s), s);
	assert.equal(r.status, 3);
	assert.ok(!r.stdout.includes("never"));
});

test("LINE_SH's marker survives a command that changes PATH or defines a printf function", () => {
	const lines = [["b.1", "printf() { :; }"], ["b.2", "PATH=/nonexistent"], ["b.3", "echo still"]];
	const r = spawnSync("/bin/sh", ["-c", LINE_SH, "/bin/sh"], { input: lines.map(([id, l]) => lineCommand(id!, l!)).join(""), cwd: "/", encoding: "utf8" });
	assert.deepEqual([...r.stdout.matchAll(/\x1e(\S+) (\d+) /g)].map((m) => m[1]), ["b.1", "b.2", "b.3"]);
	assert.ok(r.stdout.includes("still\n\x1eb.3 0 /"));
});

test("the guest scripts parse under this machine's sh; ENV_SH is ZYGOTE_SH, then zygote64's environ", () => {
	assert.equal(ENV_SH, `${ZYGOTE_SH}\nexec cat /proc/$z/environ`);
	for (const [name, sh] of Object.entries({ ENV_SH, LINE_SH, END_SH, STOP_SH })) {
		const r = spawnSync("/bin/sh", ["-n", "-c", sh], { encoding: "utf8" });
		assert.equal(r.status, 0, `${name}: ${r.stderr}`);
	}
});

test("STOP_SH: INT goes to the shell's group; KILL lists the shell's session with pgrep -s (the guest's toybox pgrep -g matches nothing)", () => {
	assert.match(STOP_SH, /^INT\) kill -s INT -- -"\$1" ;;$/m);
	assert.match(STOP_SH, /^KILL\) for p in \$\(pgrep -s "\$1"\); do \[ "\$p" = "\$1" \] \|\| kill -s KILL "\$p" 2>\/dev\/null; done ;;$/m);
	assert.ok(!STOP_SH.includes("pgrep -g"));
});

test("END_SH kills what is left of the session one pid at a time from pgrep -s (the guest's toybox pkill -s with no pattern kills nothing)", () => {
	assert.match(END_SH, /^for p in \$\(pgrep -s "\$1"\); do kill -9 "\$p" 2>\/dev\/null; done$/m);
	assert.ok(!END_SH.includes("pkill"));
});

test("lineCommand: the id, a space, the line on one line", () => {
	assert.equal(lineCommand("k.1", "ls\r\n/x\0y"), "k.1 ls  /x y\n");
});

test("ConsoleFeed: output lines, the growing last line, the marker that ends a command", () => {
	const f = new ConsoleFeed();
	f.cmd("root@wasmdroid:/ # ls");
	assert.equal(f.out("a\nb", "k.1"), null);
	assert.deepEqual(f.lines.map((l) => [l.kind, l.text]), [["cmd", "root@wasmdroid:/ # ls"], ["out", "a"], ["out", "b"]]);
	assert.deepEqual(f.out("c\n\x1ek.1 0 /system\x1e\n", "k.1"), { status: 0, cwd: "/system" });
	assert.equal(f.lines.at(-1)!.text, "bc");
});

test("ConsoleFeed: a marker cut across chunks, after output with no newline; another id's marker is text", () => {
	const f = new ConsoleFeed();
	assert.equal(f.out("abc\x1ek.", "k.2"), null);
	assert.equal(f.out("2 1 /da", "k.2"), null);
	assert.deepEqual(f.out("ta\x1e\n", "k.2"), { status: 1, cwd: "/data" });
	assert.equal(f.lines.at(-1)!.text, "abc");
	assert.equal(f.out("\x1ek.9 0 /\x1e\n", "k.3"), null);
	assert.equal(f.lines.at(-1)!.text, "k.9 0 /");
});

test("ConsoleFeed: escapes dropped, CR ends a line, the caps, ids increase", () => {
	const f = new ConsoleFeed();
	f.out("\x1b[31mred\x1b[0m\r\n\x1b]0;title\x07x\na\rb\n", null);
	assert.deepEqual(f.lines.map((l) => l.text), ["red", "x", "a", "b"]);
	f.out("y".repeat(2500) + "\n", null);
	assert.equal(f.lines.at(-1)!.text.length, 2000);
	for (let i = 0; i < 1200; i++) f.out(`n${i}\n`, null);
	assert.equal(f.lines.length, 1000);
	assert.equal(f.lines.at(-1)!.text, "n1199");
	assert.ok(f.lines.every((l, i, a) => i === 0 || l.id > a[i - 1]!.id));
});

test("ConsoleFeed: an escape cut across chunks is held back; notes and commands are lines of their own", () => {
	const f = new ConsoleFeed();
	f.out("a\x1b[3", null);
	f.out("1mb\x1b", null);
	f.out("]0;t\x1b", null);
	f.out("\\c\r", null);
	f.out("\nd\x1b(Be\x01\tf\n", null);
	f.note("Stopped.");
	assert.deepEqual(f.lines.map((l) => [l.kind, l.text]), [["out", "abc"], ["out", "de\tf"], ["note", "Stopped."]]);
	const before = f.lines;
	assert.equal(f.lines, before, "the same lines, the same array");
	f.cmd("root@wasmdroid:/ # x");
	assert.notEqual(f.lines, before, "a change, a new array");
});

test("ConsoleFeed: an unterminated OSC ends at a line's end or a marker, never swallowing the marker", () => {
	const f = new ConsoleFeed();
	assert.deepEqual(f.out("\x1b]0;binary junk\x1ek.1 0 /\x1e\n", "k.1"), { status: 0, cwd: "/" });
	const g = new ConsoleFeed();
	assert.equal(g.out("\x1b]2;no end\nnext line\n", "k.1"), null);
	assert.deepEqual(g.out("\x1ek.1 3 /data\x1e\n", "k.1"), { status: 3, cwd: "/data" });
	assert.deepEqual(g.lines.map((l) => l.text), ["", "next line"]);
});

test("ConsoleFeed: stderr between two halves of a marker on stdout neither breaks it nor ends a command; a folder with \\x1e in it", () => {
	const f = new ConsoleFeed();
	assert.equal(f.out("abc\x1ek.1 0 /da", "k.1", "out"), null);
	assert.equal(f.out("+ printf\n", "k.1", "err"), null);
	assert.deepEqual(f.out("ta\x1e\n", "k.1", "out"), { status: 0, cwd: "/data" });
	assert.equal(f.out("\x1ek.2 0 /\x1e\n", "k.2", "err"), null, "a marker only from stdout");
	assert.deepEqual(new ConsoleFeed().out("\x1ek.3 0 /data/a\x1eb\x1e\n", "k.3"), { status: 0, cwd: "/data/a\x1eb" });
});

test("ctrlOf and termKeySeq: the latched Ctrl, arrows in both cursor modes, Esc, Tab, ^C", () => {
	assert.deepEqual(["c", "C", "[", "?", "é"].map(ctrlOf), ["\x03", "\x03", "\x1b", "\x7f", "é"]);
	const plain = { ctrl: false, appCursor: false };
	assert.deepEqual(["esc", "tab", "^c", "up", "left"].map((k) => termKeySeq(k as never, plain)), ["\x1b", "\t", "\x03", "\x1b[A", "\x1b[D"]);
	assert.equal(termKeySeq("up", { ctrl: false, appCursor: true }), "\x1bOA");
	assert.equal(termKeySeq("right", { ctrl: true, appCursor: true }), "\x1b[1;5C");
	assert.equal(termKeySeq("/", { ctrl: true, appCursor: false }), "\x1f");
	assert.equal(termKeySeq("~", plain), "~");
});

test("keyboardInset: the keyboard's height under the visual viewport; none for a pinch or without one (Review Focus 4)", () => {
	assert.equal(keyboardInset(844, null), 0);
	assert.equal(keyboardInset(844, { height: 504, offsetTop: 0, scale: 1 }), 340);
	assert.equal(keyboardInset(844, { height: 504, offsetTop: 20, scale: 1 }), 320);
	assert.equal(keyboardInset(844, { height: 400, offsetTop: 0, scale: 1.5 }), 0);
	assert.equal(keyboardInset(844, { height: 900, offsetTop: 0, scale: 1 }), 0);
});

const enc = (t: string) => new TextEncoder().encode(t);
/** After every microtask and the stream reads they start. */
const tick = () => new Promise<void>((r) => setImmediate(r));
/** zygote64's environ as the fake machine prints it. */
const ENVIRON = "PATH=/product/bin:/system/bin\0ANDROID_ROOT=/system\0ANDROID_SOCKET_zygote=9\0BOOTCLASSPATH=/apex/a.jar\0";

/** A byte stream the test pushes text into; `cancelled` counts its reader's cancels. */
function pushable() {
	let ctl!: ReadableStreamDefaultController<Uint8Array>, done = false;
	const r = {
		cancelled: 0,
		stream: new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c), cancel: () => void ((done = true), r.cancelled++) }),
		push: (t: string) => ctl.enqueue(enc(t)),
		end: () => void (done || ((done = true), ctl.close())),
	};
	return r;
}

/** A fake Pty: its output pushed by the test, its writes, resizes and closes recorded, its end settled by the test or close(). */
function fakePty(pid: number) {
	const out = pushable();
	let settle!: (e: PtyEnd) => void;
	const p = {
		pid, pts: 3, cols: 52, rows: 30, exitCode: null, version: 1, features: 0, sessionId: undefined, output: out.stream,
		ended: new Promise<PtyEnd>((r) => (settle = r)),
		writes: [] as Array<string | Uint8Array>, resizes: [] as number[][], closed: 0,
		async write(d: string | Uint8Array) { p.writes.push(d); },
		resize(...a: number[]) { p.resizes.push(a); },
		kill() {},
		async close() { p.closed++; out.end(); settle({ type: "closed" }); },
		push: out.push,
		get cancelled() { return out.cancelled; },
		end(e: PtyEnd) { out.end(); settle(e); },
		async [Symbol.asyncDispose]() {},
	};
	return p;
}

/** A fake Subprocess: stdout pushed by the test, stdin's writes recorded. */
function fakeProc(pid: number) {
	const stdout = pushable(), stderr = pushable();
	let settle!: (e: PtyEnd) => void;
	const writes: unknown[] = [];
	const p = {
		pid, exitCode: null, version: 1, features: 0, stdout: stdout.stream, stderr: stderr.stream,
		stdin: new WritableStream<Uint8Array | string>({ write: (c) => void writes.push(c) }),
		ended: new Promise<PtyEnd>((r) => (settle = r)), writes, closed: 0,
		kill() {},
		async close() { p.closed++; stdout.end(); stderr.end(); settle({ type: "closed" }); },
		push: stdout.push, pushErr: stderr.push,
		end(e: PtyEnd) { stdout.end(); stderr.end(); settle(e); },
		async [Symbol.asyncDispose]() {},
	};
	return p;
}

type Exec = { argv: string[]; user: unknown };
type Spawn = { vm: string; file: string; args: readonly string[]; opts: Record<string, unknown> };

/**
 * A session on fake machines (vmA, then vmB): exec records `[file, ...args]` and the user, answers ENV_SH with ENVIRON
 * (or exit `envExit`, after `envMs` on the clock; never, with `envNever`), END_SH (never, with `endNever`; once `endGate` settles, when set) and
 * STOP_SH with exit 0; spawn records its arguments and gives a fake Pty or Subprocess (pid `pid`, 321 unless set), or
 * rejects with `spawnFail`. The sink records writes and disposals, and throws `sinkWriteFail` when set; `frame` runs at
 * once, `now` is `clock`, the nonce is abcdef012345. `o.ui` and `o.status` get the session's calls too (the page's store
 * and status lines).
 */
function harness(o: { endMs?: number; envExecMs?: number; openMs?: number; ui?: (t: Partial<TermUi>) => void; status?: (line: string | null) => void } = {}) {
	const execs: Exec[] = [], execSignals: Array<AbortSignal | undefined> = [], spawns: Spawn[] = [], statusLines: Array<string | null> = [];
	const ptys: ReturnType<typeof fakePty>[] = [], procs: ReturnType<typeof fakeProc>[] = [];
	let term: TermUi = { ...TERM_NONE };
	const h = {
		execs, execSignals, spawns, statusLines, ptys, procs,
		clock: 1000, envExit: 0, envMs: 0, envNever: false, endNever: false, spawnHang: false, sinkAppCursor: false, pid: 321,
		spawnFail: null as Error | null, sinkFail: null as Error | null, sinkWriteFail: null as Error | null, endGate: null as Promise<void> | null,
		ui: () => term,
		get pty() { return ptys.at(-1)!; },
		get proc() { return procs.at(-1)!; },
		sink: {
			writes: [] as Array<string | Uint8Array>, disposed: 0,
			write(d: string | Uint8Array) {
				if (h.sinkWriteFail) throw h.sinkWriteFail;
				h.sink.writes.push(d);
			},
			size: () => ({ cols: 52, rows: 30, xpixel: 0, ypixel: 0 }),
			appCursor: (): boolean => h.sinkAppCursor,
			focus() {},
			dispose() { h.sink.disposed++; },
		} satisfies TermSink & Record<string, unknown>,
		vmA: null as unknown as KernelHandle & { attachCalls: number },
		vmB: null as unknown as KernelHandle & { attachCalls: number },
		api: null as unknown as ReturnType<typeof termSession>,
	};
	const vm = (name: string) => {
		const v = {
			attachCalls: 0,
			async exec(file: string, args: string[] = [], opts: { user?: unknown; signal?: AbortSignal } = {}) {
				execs.push({ argv: [file, ...args], user: opts.user });
				execSignals.push(opts.signal);
				if (args[1] === ENV_SH) {
					if (h.envNever) return new Promise(() => {});
					h.clock += h.envMs;
					return h.envExit ? { stdout: "", stderr: "no zygote64 under init\n", exitCode: h.envExit, signal: null } : { stdout: ENVIRON, stderr: "", exitCode: 0, signal: null };
				}
				if (args[1] === END_SH && h.endNever) return new Promise(() => {});
				if (args[1] === END_SH && h.endGate) await h.endGate;
				return { stdout: "", stderr: "", exitCode: 0, signal: null };
			},
			async spawn(file: string, args: readonly string[], opts: Record<string, unknown>) {
				spawns.push({ vm: name, file, args, opts });
				if (h.spawnFail) throw h.spawnFail;
				// No terminal server: the SDK retries the connect until its signal aborts.
				if (h.spawnHang) {
					return new Promise((_, reject) => (opts.signal as AbortSignal).addEventListener("abort", () => reject(new PtyError("ABORTED", "kwtty: aborted while opening the session"))));
				}
				if (opts.pty === false) {
					const p = fakeProc(h.pid);
					procs.push(p);
					return p;
				}
				const p = fakePty(h.pid);
				ptys.push(p);
				return p;
			},
			async attach() {
				v.attachCalls++;
				throw new Error("no attach");
			},
		};
		return v as unknown as KernelHandle & { attachCalls: number };
	};
	h.vmA = vm("A");
	h.vmB = vm("B");
	h.api = termSession({
		ui: (t) => {
			term = { ...term, ...t };
			o.ui?.(t);
		},
		status: (l) => {
			statusLines.push(l);
			o.status?.(l);
		},
		sink: async () => {
			if (h.sinkFail) throw h.sinkFail;
			return h.sink;
		},
		frame: (f) => f(),
		now: () => h.clock,
		nonce: () => "abcdef012345",
		endMs: o.endMs,
		...(o.envExecMs !== undefined ? { envExecMs: o.envExecMs } : {}),
		...(o.openMs !== undefined ? { openMs: o.openMs } : {}),
	});
	h.api.ready(h.vmA);
	return h;
}

test("open('line'): Android's env as root, then sh -c LINE_SH on pipes as root in /, never detachable", async () => {
	const { api, execs, spawns, ui } = harness();
	await api.open("line");
	assert.deepEqual(execs[0], { argv: ["/system/bin/sh", "-c", ENV_SH], user: 0 });
	assert.deepEqual(spawns[0]!.args, ["-c", LINE_SH, "/system/bin/sh"]);
	assert.deepEqual(spawns[0]!.opts, { pty: false, user: 0, cwd: "/", env: shellEnv(parseEnviron(ENVIRON), "line").env, timeout: 30000, signal: spawns[0]!.opts.signal });
	assert.deepEqual([ui().state, ui().shape, ui().cwd], ["open", "line", "/"]);
});

test("open('pty'): the sink's size, xterm-256color, no detachable; output reaches the sink; typing while it opens follows", async () => {
	const h = harness();
	const opening = h.api.open("pty");
	h.api.input("ls\r", true);
	h.api.input("x".repeat(70 * 1024), true);
	h.api.resize(60, 20, 0, 0);
	const again = h.api.open("pty");
	await opening;
	await again;
	const { spawns } = h;
	assert.equal(spawns.length, 1, "an opening session of the same shape: nothing");
	assert.equal(spawns[0]!.args.length, 0);
	assert.ok(!("detachable" in spawns[0]!.opts));
	assert.deepEqual([spawns[0]!.opts.cols, spawns[0]!.opts.rows, spawns[0]!.opts.term, spawns[0]!.opts.user, spawns[0]!.opts.cwd], [52, 30, "xterm-256color", 0, "/"]);
	assert.deepEqual(h.pty.writes, ["ls\r"], "typing past 64 KiB while it opens is dropped");
	h.pty.push("hello"); await tick();
	assert.deepEqual(h.sink.writes, [enc("hello")]);
	assert.deepEqual(h.pty.resizes, [], "a resize before the spawn: the spawn took the sink's size");
	h.api.resize(80, 24, 640, 480);
	assert.deepEqual(h.pty.resizes, [[80, 24, 640, 480]]);
});

test("open: one 30 s budget from the open, the env's time taken from the spawn's, in whole ms; none left: no spawn, the no-server line", async () => {
	for (const [envMs, timeout] of [[12000, 18000], [12000.6, 17999]] as const) {
		const h = harness();
		h.envMs = envMs;
		await h.api.open("line");
		assert.equal(h.spawns[0]!.opts.timeout, timeout, String(envMs));
	}
	const h = harness();
	h.envMs = 30000;
	await h.api.open("line");
	assert.deepEqual([h.spawns.length, h.ui().note, h.statusLines.at(-1)], [0, TERM_NO_SERVER, "failed: no terminal server within 30000 ms"]);
});

test("open: the page ends an open at its budget, whatever the connect does: the no-server line in time, its status line in whole ms", { timeout: 5000 }, async () => {
	const h = harness({ openMs: 80 });
	h.clock = 1000.25;
	h.spawnHang = true;
	const t = performance.now();
	await h.api.open("pty");
	const took = performance.now() - t;
	assert.ok(took >= 70 && took < 580, `the no-server line after ${took} ms`);
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[0]!.end], ["ended", TERM_NO_SERVER, "failed"]);
	assert.equal(h.statusLines.at(-1), "failed: no terminal server within 80 ms");
	assert.equal(h.spawns[0]!.opts.timeout, 80, "the spawn's own timeout: what is left, whole ms");
	assert.equal((h.spawns[0]!.opts.signal as AbortSignal).aborted, true, "the spawn is aborted at the budget");
});

test("run: the command line, its output, the marker's folder, one command at a time", async () => {
	const h = harness();
	await h.api.open("line");
	assert.equal(h.api.run("cd /data"), true);
	assert.deepEqual(h.proc.writes, [lineCommand("abcdef012345.1", "cd /data")]);
	assert.equal(h.ui().running, true);
	assert.equal(h.api.run("ls"), false, "one at a time");
	h.proc.push("\x1eabcdef012345.1 0 /data\x1e\n"); await tick();
	assert.deepEqual([h.ui().running, h.ui().cwd], [false, "/data"]);
	assert.deepEqual(h.ui().lines.map((l) => [l.kind, l.text]), [["cmd", "root@wasmdroid:/ # cd /data"]]);
	assert.equal(h.api.run("ls"), true);
	h.proc.push("a\nb\n"); h.proc.pushErr("oops\n"); await tick();
	assert.deepEqual(h.ui().lines.map((l) => [l.kind, l.text]), [["cmd", "root@wasmdroid:/ # cd /data"], ["cmd", "root@wasmdroid:/data # ls"], ["out", "a"], ["out", "b"], ["out", "oops"]]);
	assert.deepEqual(h.proc.writes.at(-1), lineCommand("abcdef012345.2", "ls"));
});

test("stop: SIGINT to the shell's group, SIGKILL to the rest from 2 s on, Stopped. after the marker", async () => {
	const h = harness();
	await h.api.open("line");
	h.api.stop();
	assert.equal(h.execs.filter((e) => e.argv[2] === STOP_SH).length, 0, "no command runs: nothing");
	assert.equal(h.api.run("sleep 100"), true);
	h.api.stop();
	h.clock += 1000;
	h.api.stop();
	h.clock += 1000;
	h.api.stop();
	assert.deepEqual(h.execs.filter((e) => e.argv[2] === STOP_SH).map((e) => [e.argv.slice(4), e.user]), [[["321", "INT"], 0], [["321", "KILL"], 0]]);
	h.proc.push("\x1eabcdef012345.1 130 /\x1e\n"); await tick();
	assert.deepEqual([h.ui().lines.at(-1)!.kind, h.ui().lines.at(-1)!.text, h.ui().running], ["note", TERM_STOPPED, false]);
	assert.equal(h.api.run("true"), true);
	h.proc.push("\x1eabcdef012345.2 0 /\x1e\n"); await tick();
	assert.notEqual(h.ui().lines.at(-1)!.text, TERM_STOPPED, "only after a Stop");
});

test("the console's shell's own stderr between two halves of a marker: the command still ends", async () => {
	const h = harness();
	await h.api.open("line");
	h.api.run("cd /data");
	h.proc.push("\x1eabcdef012345.1 0 /da"); await tick();
	h.proc.pushErr("+ printf\n"); await tick();
	h.proc.push("ta\x1e\n"); await tick();
	assert.deepEqual([h.ui().running, h.ui().cwd], [false, "/data"]);
});

test("Stop again 2 s or more after the KILL ends the shell (a console stuck in a command has a way out)", async () => {
	const h = harness();
	await h.api.open("line");
	h.api.run("exec >/dev/null");
	h.api.stop();
	h.clock += 2000;
	h.api.stop();
	h.clock += 1000;
	h.api.stop();
	assert.equal(h.ui().state, "open", "within 2 s of the KILL: nothing");
	h.clock += 1000;
	h.api.stop();
	assert.deepEqual([h.ui().state, h.ui().note, h.ui().running, h.api.runs[0]!.end], ["ended", termEndText({ kind: "stop" }), false, "stop"]);
	await tick();
	assert.equal(h.proc.closed, 1);
	await h.api.end("save");
	assert.deepEqual(h.execs.filter((e) => e.argv[2] === END_SH).map((e) => e.argv[4]), ["321"]);
});

test("a late Stop: its exec is aborted once the command ended by itself, and Stopped. only for a status above 128", async () => {
	const h = harness();
	await h.api.open("line");
	h.api.run("sleep 1");
	h.api.stop();
	const at = h.execs.findIndex((e) => e.argv[2] === STOP_SH);
	assert.equal(h.execSignals[at]!.aborted, false);
	h.proc.push("\x1eabcdef012345.1 0 /\x1e\n"); await tick();
	assert.equal(h.execSignals[at]!.aborted, true, "an INT not sent yet is not sent into the next command");
	assert.deepEqual([h.ui().running, h.ui().lines.some((l) => l.text === TERM_STOPPED)], [false, false]);
});

test("end before a save: the connection closed, then END_SH as root with the shell's pid, the note (Review Focus 1)", async () => {
	const h = harness();
	await h.api.open("pty");
	await h.api.end("save");
	assert.equal(h.pty.closed, 1);
	assert.deepEqual(h.execs.at(-1), { argv: ["/system/bin/sh", "-c", END_SH, "sh", "321"], user: 0 });
	assert.deepEqual([h.ui().state, h.ui().note], ["ended", termEndText({ kind: "save" })]);
	assert.deepEqual(h.statusLines, ["opening (panel)", "open: pid 321 (panel)", "ended: save"]);
	assert.equal(h.api.runs[0]!.end, "save");
	await h.api.end("share");
	assert.equal(h.ui().note, termEndText({ kind: "save" }), "an ended session keeps its note");
	assert.equal(h.execs.filter((e) => e.argv[2] === END_SH).length, 1);
	// A line session: the same.
	await h.api.open("line");
	assert.equal(h.sink.disposed, 1, "the earlier session's sink is disposed");
	const end = h.api.end("share");
	assert.deepEqual([h.ui().state, h.ui().note], ["ended", termEndText({ kind: "share" })], "the note at once");
	await end;
	assert.equal(h.proc.closed, 1);
	assert.deepEqual(h.execs.at(-1), { argv: ["/system/bin/sh", "-c", END_SH, "sh", "321"], user: 0 });
});

test("end resolves within END_MS when the guest never answers, and twice is once (Review Focus 1, 5)", async () => {
	const h = harness({ endMs: 50 });
	await h.api.open("line");
	h.endNever = true;
	const t0 = performance.now();
	const a = h.api.end("save"), b = h.api.end("off");
	await Promise.all([a, b]);
	const ms = performance.now() - t0;
	assert.ok(ms >= 40 && ms < 1000, `${ms} ms`);
	assert.equal(h.execs.filter((e) => e.argv[2] === END_SH).length, 1);
	assert.equal(h.ui().note, termEndText({ kind: "save" }));
});

test("an open that waited for an earlier end and starts a shell meanwhile: a save's end ends that one too", async () => {
	const h = harness();
	await h.api.open("line");
	let release!: () => void;
	h.endGate = new Promise<void>((r) => (release = r));
	h.api.layoutChanged("wide");
	const opening = h.api.open("pty");
	let saved = false;
	const save = h.api.end("save").then(() => void (saved = true));
	await tick();
	assert.equal(saved, false);
	release();
	await save;
	await opening;
	await tick();
	assert.deepEqual(h.spawns.map((x) => x.args.length ? "line" : "pty"), ["line"], "no shell spawned for the save");
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[1]!.end], ["ended", termEndText({ kind: "save" }), "save"]);
});

test("end while a shell opens: the open stops, the end's text stands", async () => {
	const h = harness();
	const opening = h.api.open("line");
	await h.api.end("share");
	await opening;
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[0]!.end], ["ended", termEndText({ kind: "share" }), "share"]);
	assert.equal(h.spawns.length, 0, "aborted before the spawn");
});

test("never(): no status line on a visit that never opens the terminal; the line once the terminal is opened", async () => {
	const h = harness();
	h.api.never("this page serves no Android");
	assert.deepEqual([h.ui().ready, h.statusLines, h.execs, h.spawns], [false, [], [], []], "as before the terminal: nothing in window.android's state");
	await h.api.open("line");
	assert.deepEqual([h.statusLines, h.execs, h.spawns], [["unavailable: this page serves no Android"], [], []]);
	// Opened before: the line at once.
	const g = harness();
	await g.api.open("line");
	g.api.never("Android did not start");
	assert.deepEqual([g.ui().ready, g.statusLines.at(-1)], [false, "unavailable: Android did not start"]);
});

test("no session: end() and machineEnded() change nothing but ready", async () => {
	const h = harness();
	await h.api.end("save");
	h.api.layoutChanged("wide");
	h.api.machineEnded();
	assert.deepEqual([h.execs, h.statusLines, h.ui().state, h.ui().ready], [[], [], "none", false]);
});

test("Save snapshot's hook: end('off'), then machineEnded(): no shell starts; ready() after a refused save: New shell starts one", async () => {
	const h = harness();
	await h.api.open("pty");
	await h.api.end("off");
	h.api.machineEnded();
	assert.deepEqual([h.ui().state, h.ui().note, h.ui().ready], ["ended", termEndText({ kind: "off" }), false]);
	await h.api.open("pty");
	assert.equal(h.spawns.length, 1, "no machine for the terminal in the quiet: nothing spawned");
	h.api.ready(h.vmA);
	assert.deepEqual([h.ui().ready, h.ui().note], [true, termEndText({ kind: "off" })], "the end's line stays until New shell");
	await h.api.open("pty");
	assert.deepEqual([h.spawns.length, h.ui().state], [2, "open"]);
});

test("Save snapshot's hook: machineEnded() in the same task as end('off'): no machine for the terminal at once, END_SH still ends the shell, and no shell starts while it runs", async () => {
	const h = harness();
	await h.api.open("line");
	let release!: () => void;
	h.endGate = new Promise<void>((r) => (release = r));
	const done = h.api.end("off");
	h.api.machineEnded();
	assert.deepEqual([h.ui().ready, h.ui().state, h.ui().note], [false, "ended", termEndText({ kind: "off" })], "off from the hook's start");
	await h.api.open("line");
	await tick();
	assert.equal(h.spawns.length, 1, "a press while END_SH runs starts no shell");
	release();
	await done;
	assert.deepEqual(h.execs.filter((e) => e.argv[2] === END_SH).map((e) => e.argv.at(-1)), ["321"], "END_SH ran for the shell");
	assert.equal(h.ui().ready, false);
});

test("a replaced phone after an end the person caused, or after the machine stopped: a fresh start, its old lines gone; Off's line stays while no machine comes", async () => {
	const h = harness();
	await h.api.open("line");
	h.api.run("echo hi");
	h.proc.push("hi\n\x1eabcdef012345.1 0 /data\x1e\n"); await tick();
	await h.api.end("save");
	h.api.ready(h.vmB);
	assert.deepEqual([h.ui().state, h.ui().note, h.ui().lines, h.ui().cwd, h.ui().running], ["none", null, [], "/", false]);
	const g = harness();
	await g.api.open("pty");
	g.api.machineEnded();
	assert.deepEqual([g.ui().note, termStartNeeded(g.ui(), "wide")], [termEndText({ kind: "off" }), false], "Off: its line, and New shell");
	g.api.ready(g.vmB);
	assert.deepEqual([g.ui().state, g.ui().note, termStartNeeded(g.ui(), "wide")], ["none", null, true]);
});

test("Off and the machine's end: the off note, also over a lost end, and kept after one", async () => {
	const h = harness();
	await h.api.open("pty");
	h.pty.end({ type: "lost" }); await tick();
	assert.deepEqual([h.ui().state, h.ui().note], ["ended", termEndText({ kind: "lost" })]);
	h.api.machineEnded();
	assert.deepEqual([h.ui().note, h.ui().ready, h.api.runs[0]!.end, h.statusLines.at(-1)], [termEndText({ kind: "off" }), false, "off", "ended: off"]);
	const g = harness();
	await g.api.open("line");
	g.api.machineEnded();
	g.proc.end({ type: "lost" }); await tick();
	assert.deepEqual([g.ui().state, g.ui().note, g.ui().ready], ["ended", termEndText({ kind: "off" }), false]);
	assert.equal(g.proc.closed, 1);
	assert.equal(g.execs.filter((e) => e.argv[2] === END_SH).length, 0, "the machine is gone: no END_SH");
	await g.api.open("line");
	assert.equal(g.spawns.length, 1, "no machine: no new shell");
});

test("one session per page: open('line') ends a pty session first; layoutChanged ends the other layout's shape only", async () => {
	const h = harness();
	await h.api.open("pty");
	await h.api.open("line");
	assert.equal(h.ptys[0]!.closed, 1);
	assert.equal(h.api.runs[0]!.end, "layout");
	assert.deepEqual([h.ui().state, h.ui().shape], ["open", "line"]);
	h.api.layoutChanged("stack");
	assert.equal(h.ui().state, "open", "a line session stays on a stacked page");
	h.api.layoutChanged("wide");
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[1]!.end], ["ended", termEndText({ kind: "layout" }), "layout"]);
	await h.api.open("pty");
	h.api.layoutChanged("wide");
	assert.equal(h.ui().state, "open", "a pty session stays on a wide page");
	h.api.layoutChanged("stack");
	assert.equal(h.api.runs[2]!.end, "layout");
});

/** TermPanel.tsx or TermSheet.tsx drawn with the store as it is. */
async function view(name: "TermPanel" | "TermSheet"): Promise<string> {
	const m = await loadTsx(new URL(`../src/components/android/${name}.tsx`, import.meta.url));
	return renderToStaticMarkup(createElement(m[name] as () => null));
}

test("term: a crossing ends only the other layout's shell", async (t) => {
	// As the page wires it: the store's term (uiTerm), and the store's crossing telling the session (setLayout).
	const was = androidUi.get();
	t.after(() => {
		setTermApi(null);
		androidUi.set({ term: TERM_NONE, layout: was.layout, column: was.column, bench: was.bench, phase: was.phase, runningSince: was.runningSince });
	});
	const h = harness({ ui: uiTerm });
	setTermApi(h.api);
	const S = { w: 1080, h: 1920 }, WIDE = { w: 1440, h: 900 }, STACK = { w: 880, h: 800 };
	androidUi.set({ phase: "phone", runningSince: 1, ended: false, saving: false });
	setLayout(WIDE, S);
	showTerm();
	await h.api.open("pty");
	// Another tab, the panel closed and opened again: the same shell, its connection open.
	uiBottom("logcat");
	hideTerm();
	showTerm();
	assert.deepEqual([h.ui().state, h.ui().shape, h.pty.closed, h.api.runs.length], ["open", "pty", 0, 1]);
	// Wide to stacked: the panel's shell ends; the terminal stays open, its sheet with the end's line and New shell.
	setLayout(STACK, S);
	await tick();
	assert.deepEqual([androidUi.get().layout, termShown(androidUi.get()), h.api.runs[0]!.end, h.ui().state, h.ui().note], ["stack", true, "layout", "ended", termEndText({ kind: "layout" })]);
	const sheet = await view("TermSheet");
	assert.ok(sheet.includes(`>${TERM_NEW_LABEL}<`) && sheet.includes(termEndText({ kind: "layout" })) && !sheet.includes('id="term-input"'), sheet);
	// New shell there: the console's shell; a resize that stays stacked ends nothing.
	await h.api.open("line");
	setLayout({ w: 500, h: 800 }, S);
	assert.deepEqual([h.ui().state, h.ui().shape, h.api.runs.length, h.api.runs[1]!.end], ["open", "line", 2, undefined]);
	assert.ok((await view("TermSheet")).includes('id="term-input"'));
	// Stacked to wide: the console's shell ends; the panel shows the end's line and New shell, no key bar.
	setLayout(WIDE, S);
	await tick();
	assert.deepEqual([termShown(androidUi.get()), h.api.runs[1]!.end, h.ui().state], [true, "layout", "ended"]);
	const panel = await view("TermPanel");
	assert.ok(panel.includes(`>${TERM_NEW_LABEL}<`) && !panel.includes("term-keys") && !/<section id="term-panel"[^>]*data-hidden/.test(panel), panel);
	// A pty opened again stays through a resize that stays wide.
	await h.api.open("pty");
	setLayout({ w: 1600, h: 900 }, S);
	assert.deepEqual([h.ui().state, h.ui().shape, h.api.runs.length, h.api.runs[2]!.end], ["open", "pty", 3, undefined]);
	assert.ok((await view("TermPanel")).includes('class="term-keys"'));
	// Never the pty in the line console (nor the console in the panel): a view of the other shape shows New shell.
	assert.deepEqual([termView(h.ui(), "pty"), termView(h.ui(), "line"), termView(TERM_NONE, "line")], ["shell", "ended", "none"]);
	androidUi.set({ layout: "stack" });
	const other = await view("TermSheet");
	assert.ok(other.includes(`>${TERM_NEW_LABEL}<`) && !other.includes('id="term-input"'), other);
	androidUi.set({ layout: "wide" });
});

test("a new machine ends the old one's session; no spawn is detachable and no attach is made (Review Focus 3)", async () => {
	const h = harness();
	await h.api.open("pty");
	h.api.ready(h.vmB);
	await tick();
	assert.equal(h.ptys[0]!.closed, 1);
	assert.equal(h.api.runs[0]!.end, "off");
	// The phone was replaced (a restore), not ended by the person: no end line, and the tile starts a fresh shell.
	assert.deepEqual([h.ui().state, h.ui().note, h.ui().shape, h.ui().ready], ["none", null, null, true]);
	assert.equal(termStartNeeded(h.ui(), "wide"), true);
	await h.api.open("line");
	assert.deepEqual([h.ui().state, h.ui().note, h.ui().cwd], ["open", null, "/"]);
	assert.deepEqual(h.spawns.map((s) => s.vm), ["A", "B"]);
	assert.equal(h.execs.filter((e) => e.argv[2] === ENV_SH).length, 2, "Android's env read again on the new machine");
	assert.equal(h.vmA.attachCalls + h.vmB.attachCalls, 0);
	assert.ok(h.spawns.every((s) => !("detachable" in s.opts)));
});

test("kwtty gone: no server in 30 s, refused, a lost session (Review Focus 5)", async () => {
	const h = harness();
	h.spawnFail = new PtyError("ETIMEDOUT", "kwtty: no answer");
	await h.api.open("pty");
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[0]!.end], ["ended", TERM_NO_SERVER, "failed"]);
	h.spawnFail = new PtyError("EREMOTE", "kwtty: no user 0");
	await h.api.open("line");
	assert.deepEqual([h.ui().note, h.statusLines.at(-1)], [termFailed("no user 0"), "failed: no user 0"]);
	h.spawnFail = null;
	await h.api.open("pty");
	h.pty.end({ type: "lost" }); await tick();
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[2]!.end], ["ended", termEndText({ kind: "lost" }), "lost"]);
	await h.api.end("save");
	assert.equal(h.ui().note, termEndText({ kind: "lost" }), "a save after it finishes, the note kept");
	h.sinkFail = new Error("the terminal did not load");
	await h.api.open("pty");
	assert.equal(h.ui().note, termFailed("the terminal did not load"));
});

test("the shell's own end: exit and signal in their words", async () => {
	const h = harness();
	await h.api.open("pty");
	h.pty.end({ type: "exit", code: 3 }); await tick();
	assert.deepEqual([h.ui().state, h.ui().note, h.statusLines.at(-1)], ["ended", termEndText({ kind: "exit", code: 3 }), "ended: exit"]);
	await h.api.open("line");
	h.proc.end({ type: "signal", signal: 9, coreDumped: false }); await tick();
	assert.equal(h.ui().note, termEndText({ kind: "signal", signal: 9 }));
});

test("the shell's own exit: END_SH for its session first (a job left by `cmd &`, then `exit`), and a save meanwhile waits for it (Review Focus 1)", async () => {
	const h = harness();
	const endShs = () => h.execs.filter((e) => e.argv[2] === END_SH).length;
	await h.api.open("line");
	let release!: () => void;
	h.endGate = new Promise<void>((r) => (release = r));
	h.proc.end({ type: "exit", code: 0 }); await tick();
	assert.deepEqual(h.execs.at(-1), { argv: ["/system/bin/sh", "-c", END_SH, "sh", "321"], user: 0 }, "END_SH for the shell's session, as root");
	assert.equal(h.ui().state, "open", "not ended until END_SH has run");
	assert.equal(h.api.run("ls"), false, "no command into a shell that exited");
	let saved = false;
	const save = h.api.end("save").then(() => void (saved = true));
	await tick();
	assert.equal(saved, false, "a save waits for it");
	release();
	await save;
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[0]!.end, h.statusLines.at(-1)], ["ended", termEndText({ kind: "exit", code: 0 }), "exit", "ended: exit"]);
	assert.equal(endShs(), 1, "one END_SH");
	assert.equal(h.proc.closed, 0, "the connection ends with the shell: its last output is still read");
	// A lost connection is not the shell's exit: it shows at once, with no END_SH.
	await h.api.open("pty");
	h.pty.end({ type: "lost" }); await tick();
	assert.deepEqual([h.ui().state, endShs()], ["ended", 1]);
	// The machine's end while END_SH runs: off at once, and the shell's end does not replace it.
	await h.api.open("pty");
	h.endGate = new Promise<void>((r) => (release = r));
	h.pty.end({ type: "signal", signal: 9, coreDumped: false }); await tick();
	h.api.machineEnded();
	assert.equal(h.ui().note, termEndText({ kind: "off" }));
	release(); await tick();
	assert.deepEqual([h.ui().note, h.api.runs[2]!.end], [termEndText({ kind: "off" }), "off"]);
});

test("a session that ended without its END_SH (lost) is swept by the next end, once (Review Focus 1)", async () => {
	const h = harness();
	const endShs = () => h.execs.filter((e) => e.argv[2] === END_SH).map((e) => e.argv[4]);
	await h.api.open("pty");
	h.pty.end({ type: "lost" }); await tick();
	assert.deepEqual(endShs(), [], "a lost end shows at once, with no END_SH");
	// New shell takes its place: the lost one's session is still swept by the next save, beside the new one's END_SH.
	h.pid = 400;
	await h.api.open("pty");
	await h.api.end("save");
	assert.deepEqual(endShs().sort(), ["321", "400"]);
	await h.api.end("share");
	assert.deepEqual(endShs().sort(), ["321", "400"], "swept once: a second end runs none");
	// With no session open, a save still sweeps one that was lost.
	h.pid = 500;
	await h.api.open("line");
	h.proc.end({ type: "lost" }); await tick();
	await h.api.end("save");
	assert.deepEqual(endShs().slice(2), ["500"]);
});

test("the sweep: kwtty still gone resolves within END_MS and is tried again at the next end; a new machine drops the old one's", async () => {
	const h = harness({ endMs: 50 });
	const endShs = () => h.execs.filter((e) => e.argv[2] === END_SH).length;
	await h.api.open("line");
	h.proc.end({ type: "lost" }); await tick();
	h.endNever = true;
	const t0 = performance.now();
	await h.api.end("save");
	const ms = performance.now() - t0;
	assert.ok(ms >= 40 && ms < 1000, `${ms} ms`);
	assert.equal(endShs(), 1);
	h.endNever = false;
	await h.api.end("save");
	assert.equal(endShs(), 2, "not answered: tried again");
	await h.api.end("save");
	assert.equal(endShs(), 2, "answered: done");
	// An END_SH of the page's end past END_MS leaves the session to the next end too.
	await h.api.open("pty");
	h.endNever = true;
	await h.api.end("layout");
	h.endNever = false;
	await h.api.end("save");
	assert.equal(endShs(), 4);
	// Lost on machine A, then machine B: A's session is not swept on B.
	await h.api.open("pty");
	h.pty.end({ type: "lost" }); await tick();
	h.api.ready(h.vmB);
	await h.api.end("save");
	assert.equal(endShs(), 4);
});

test("a failure after the spawn closes the shell's connection and leaves its session to the next end's sweep", async () => {
	const h = harness();
	h.envExit = 1;
	h.sinkWriteFail = new Error("the terminal broke");
	await h.api.open("pty");
	assert.deepEqual([h.ui().state, h.ui().note, h.api.runs[0]!.end, h.pty.closed], ["ended", termFailed("the terminal broke"), "failed", 1]);
	await h.api.end("save");
	assert.deepEqual(h.execs.filter((e) => e.argv[2] === END_SH).map((e) => e.argv[4]), ["321"]);
});

test("a guest that takes the env's exec and goes quiet: the open goes on without Android's env after its wait, or stops at an end", async () => {
	const h = harness({ envExecMs: 50 });
	h.envNever = true;
	const t0 = performance.now();
	await h.api.open("line");
	const ms = performance.now() - t0;
	assert.ok(ms >= 40 && ms < 1000, `${ms} ms`);
	assert.deepEqual([h.ui().state, h.api.runs[0]!.android, h.ui().lines.map((l) => l.text)], ["open", false, [TERM_NO_ANDROID_ENV]]);
	// An end while it waits: the open stops at once, not after the wait.
	const g = harness({ endMs: 50, envExecMs: 60_000 });
	g.envNever = true;
	const opening = g.api.open("line");
	await tick();
	await g.api.end("save");
	await opening;
	assert.deepEqual([g.ui().state, g.ui().note, g.spawns.length], ["ended", termEndText({ kind: "save" }), 0]);
});

test("without Android's env the shell still starts, and says so once", async () => {
	const h = harness();
	h.envExit = 1;
	await h.api.open("line");
	assert.deepEqual(h.spawns[0]!.opts.env, shellEnv(null, "line").env);
	assert.deepEqual(h.ui().lines.map((l) => [l.kind, l.text]), [["note", TERM_NO_ANDROID_ENV]]);
	assert.equal(h.api.runs[0]!.android, false);
	await h.api.end("layout");
	await h.api.open("pty");
	assert.deepEqual(h.sink.writes, [`\x1b[90m${TERM_NO_ANDROID_ENV}\x1b[0m\r\n`]);
	assert.equal(h.execs.filter((e) => e.argv[2] === ENV_SH).length, 2, "a failure is not kept");
	h.envExit = 0;
	await h.api.end("layout");
	await h.api.open("line");
	await h.api.end("layout");
	await h.api.open("line");
	assert.equal(h.execs.filter((e) => e.argv[2] === ENV_SH).length, 3, "once read, kept for the machine");
	assert.equal(h.api.runs[3]!.android, true);
});

test("no typed line and no output in runs or status lines (Review Focus 2)", async () => {
	const h = harness();
	await h.api.open("line");
	h.api.run("echo wasmdroid-typed-1f2e");
	h.proc.push("wasmdroid-out-9a8b\n\x1eabcdef012345.1 0 /\x1e\n"); await tick();
	await h.api.end("layout");
	await h.api.open("pty");
	h.api.input("true wasmdroid-typed-77\r", true);
	h.pty.push("wasmdroid-out-66"); await tick();
	await h.api.end("save");
	const seen = JSON.stringify({ runs: h.api.runs, status: h.statusLines });
	for (const m of ["wasmdroid-typed", "wasmdroid-out"]) assert.ok(!seen.includes(m), m);
});

test("as the page wires it, typed lines and output stay in the store: never in window.android, facts, reports or status lines (Review Focus 2)", async (t) => {
	t.after(() => androidUi.set({ term: TERM_NONE }));
	// android.ts's session: the store's term (uiTerm), and the status line `term` among the page's (window.android.state).
	const state: Record<string, string> = {};
	const h = harness({ ui: uiTerm, status: (v) => void (v === null ? delete state.term : (state.term = v)) });
	await h.api.open("line");
	h.api.run("echo wasmdroid-typed-1f2e");
	h.proc.push("wasmdroid-out-9a8b\n\x1eabcdef012345.1 0 /\x1e\n"); await tick();
	const lines = JSON.stringify(androidUi.get().term.lines);
	assert.ok(lines.includes("wasmdroid-typed-1f2e") && lines.includes("wasmdroid-out-9a8b"), "the console's lines are in the store");
	await h.api.end("save");
	const seen = JSON.stringify({ state, term: h.api.runs });
	for (const m of ["wasmdroid-typed", "wasmdroid-out"]) assert.ok(!seen.includes(m), m);
	// android.ts gives window.android the runs only and the status lines `term` only, and reads nothing else of the
	// session or the store's term: its facts, reports, toasts and log are made of its own values.
	const src = code(join(SRC, "android.ts"));
	assert.match(src, /\bpage\.term = term\.runs;/);
	assert.match(src, /\bstatus: \(v\) => status\("term", v\)/);
	assert.deepEqual([...new Set([...src.matchAll(/(?<![\w$.-])term\.(\w+)/g)].map((m) => m[1]))].sort(), ["end", "machineEnded", "never", "ready", "runs"]);
	assert.deepEqual(src.match(/\.term\b/g), [".term"], "page.term only: the store's term is not read");
	assert.ok(!/\.lines\b/.test(src), "no console line is read");
});

test("a sink that throws: the pump cancels the pty's output, so the rest is discarded and the shell's end can still come", async () => {
	const h = harness();
	await h.api.open("pty");
	h.sinkWriteFail = new Error("the terminal broke");
	h.pty.push("x"); await tick();
	assert.equal(h.pty.cancelled, 1);
});

test("keys: Ctrl latches for one key or one typed character", async () => {
	const h = harness();
	await h.api.open("pty");
	h.api.key("ctrl"); assert.equal(h.ui().ctrl, true);
	h.api.input("c", true); assert.deepEqual(h.pty.writes.at(-1), "\x03"); assert.equal(h.ui().ctrl, false);
	h.sinkAppCursor = true; h.api.key("up"); assert.equal(h.pty.writes.at(-1), "\x1bOA");
	h.api.key("ctrl"); h.api.key("right"); assert.equal(h.pty.writes.at(-1), "\x1b[1;5C"); assert.equal(h.ui().ctrl, false);
	h.api.key("ctrl"); h.api.input("ab", true); assert.equal(h.pty.writes.at(-1), "ab", "not one character: as typed"); assert.equal(h.ui().ctrl, true);
	h.api.input("x"); assert.equal(h.pty.writes.at(-1), "x", "not typed (a paste): as it is");
});

// The page's sources as text, comments dropped (a header may name a module), for the import guard below.
const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
	e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);
const code = (file: string) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

test("only android-wterm.ts imports @wterm/dom, and the page reaches it only through import()", () => {
	const wterm = readFileSync(join(SRC, "android-wterm.ts"), "utf8");
	assert.match(wterm, /^import "@wterm\/dom\/src\/terminal\.css";$/m);
	assert.match(wterm, /^import \{[^}]*\bWTerm\b[^}]*\} from "@wterm\/dom";$/m);
	const files = sources(SRC);
	for (const f of files) {
		if (["wterms.ts", "boot.ts", "android-wterm.ts"].includes(f.slice(SRC.length))) continue;
		const c = code(f);
		assert.ok(!/from "@wterm\/dom|import "@wterm\/dom|import\("@wterm\/dom/.test(c), `${f.slice(SRC.length)} imports @wterm/dom`);
	}
	for (const f of files) {
		const c = code(f);
		// A static import of it takes its types only; any other mention is the dynamic import (a chunk of its own).
		const typeOnly = [...c.matchAll(/\bimport\s+type\s[^;]*?\bfrom\s+"[./]*\/?android-wterm\.ts"/g)].map((m) => [m.index, m.index + m[0].length]);
		for (const m of c.matchAll(/android-wterm\.ts/g)) {
			const dynamic = c.slice(m.index - 'import("./'.length, m.index + 'android-wterm.ts")'.length) === 'import("./android-wterm.ts")';
			const typed = typeOnly.some(([a, b]) => a! <= m.index && m.index < b!);
			assert.ok(dynamic || typed, `${f.slice(SRC.length)}: ${c.slice(m.index - 40, m.index + 20).trim()}`);
		}
	}
});
