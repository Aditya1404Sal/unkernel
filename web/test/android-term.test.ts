// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the root terminal (src/android-term.ts) without a DOM or a kernel: zygote64's environment as the
// shell gets it (parseEnviron, shellEnv), the line console's loop (LINE_SH, run under this machine's sh, and
// lineCommand), its output parser (ConsoleFeed: lines, the marker that ends a command, escapes, the caps), the key
// bar's bytes (ctrlOf, termKeySeq) and the on-screen keyboard's height (keyboardInset).
//
//   node --test web/test/android-term.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ZYGOTE_SH } from "../src/android-manifest.ts";
import {
	ConsoleFeed, END_SH, ENV_MAX, ENV_SH, LINE_SH, STOP_SH, ctrlOf, keyboardInset, lineCommand, parseEnviron, shellEnv, termKeySeq,
} from "../src/android-term.ts";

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

test("the guest scripts parse under this machine's sh; ENV_SH is ZYGOTE_SH, then zygote64's environ", () => {
	assert.equal(ENV_SH, `${ZYGOTE_SH}\nexec cat /proc/$z/environ`);
	for (const [name, sh] of Object.entries({ ENV_SH, LINE_SH, END_SH, STOP_SH })) {
		const r = spawnSync("/bin/sh", ["-n", "-c", sh], { encoding: "utf8" });
		assert.equal(r.status, 0, `${name}: ${r.stderr}`);
	}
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
