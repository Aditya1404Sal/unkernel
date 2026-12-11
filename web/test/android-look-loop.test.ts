// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the look service's wake (src/android-look-loop.ts): the repo's look.sh holds the loop's two lines (its
// USR1 trap and its 20 s wait); USR1 to the image's 20 s loop only, twice, run in a real shell on a folder of its own
// with stand-ins for getprop, setprop, mount and sleep, and never a bind or a restart of kwlook; the loop's two lines run
// as a loop of their own; and the page's call through the exec path against a fake machine, and the night mode's send
// that wakes after a set.
//
//   node --test web/test/android-look-loop.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import * as lookLoop from "../src/android-look-loop.ts";
import { LOOK_LOOP_WAKE, LOOP_LINE_20, SLEEP_LINE_20, lookLoopWake, nightThenWake, wakeLookLoop, type LookLoopPaths } from "../src/android-look-loop.ts";

/** The repo's look.sh: the image's look service, kwlook. */
const LOOK_SH = readFileSync(new URL("../../guest/distro/android/rootfs/usr/lib/kw-android/look.sh", import.meta.url), "utf8");
/** SigCgt of a kwlook without the USR1 trap (an older image's 2 s loop) and of the 20 s loop (USR1, bit 9, caught), as the spike read them. */
const CGT_2S = "0000004c4801e4ff", CGT_20S = "0000004c4801e6ff";
const skip = process.platform === "win32";

/**
 * A guest of its own in a folder: /proc and the properties (one file each), and stand-ins for getprop, setprop and
 * mount that log their calls (the wake must make none of the last two), and sleep (none: the tests do not wait, unless
 * `realSleep`).
 */
function guest(t: { after: (f: () => void) => void }, opts: { realSleep?: boolean } = {}) {
	const dir = mkdtempSync(path.join(tmpdir(), "look-loop-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const bin = path.join(dir, "bin"), props = path.join(dir, "props");
	for (const d of [bin, props, path.join(dir, "proc")]) mkdirSync(d);
	const paths: LookLoopPaths = { proc: path.join(dir, "proc") };
	const tool = (name: string, body: string) => writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
	tool("getprop", `cat '${props}'/"$1" 2>/dev/null; exit 0`);
	tool("setprop", `echo "$*" >> '${dir}/setprop.log'`);
	tool("mount", `echo "$*" >> '${dir}/mount.log'`);
	if (!opts.realSleep) tool("sleep", "exit 0");
	const prop = (name: string, value: string) => writeFileSync(path.join(props, name), `${value}\n`);
	/** A running kwlook: its pid and SigCgt. */
	const kwlook = (pid: number, cgt: string) => {
		prop("init.svc.kwlook", "running");
		prop("init.svc_debug_pid.kwlook", String(pid));
		mkdirSync(path.join(paths.proc, String(pid)), { recursive: true });
		writeFileSync(path.join(paths.proc, String(pid), "status"), `Name:\tsh\nSigCgt:\t${cgt}\n`);
	};
	const run = (script: string) => {
		const r = spawnSync("/bin/sh", ["-c", script], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
		return { code: r.status, out: r.stdout, err: r.stderr };
	};
	const log = (name: string) => (existsSync(path.join(dir, name)) ? readFileSync(path.join(dir, name), "utf8") : "");
	return { dir, paths, prop, kwlook, run, log };
}

test("the wake's script names /proc and changes nothing on disk", () => {
	assert.equal(LOOK_LOOP_WAKE, lookLoopWake());
	assert.ok(LOOK_LOOP_WAKE.includes("'/proc'/"));
	assert.ok(!LOOK_LOOP_WAKE.includes("look.sh"), "the wake changes nothing on disk");
	assert.equal(LOOP_LINE_20, 'trap "woke=1" USR1; while :; do');
	assert.equal(SLEEP_LINE_20, '\t[ -n "$woke" ] || { sleep 20 & wait $! || kill $! 2>/dev/null; }; woke=');
});

test("the image's look.sh sets the USR1 trap before its loop and waits 20 s, cut short by USR1, as the wake needs", () => {
	const lines = LOOK_SH.split("\n");
	assert.equal(lines.filter((l) => l === LOOP_LINE_20).length, 1, "one loop line, with the trap");
	assert.equal(lines.filter((l) => l === SLEEP_LINE_20).length, 1, "one 20 s wait");
	const loop = lines.indexOf(LOOP_LINE_20), wait = lines.indexOf(SLEEP_LINE_20);
	assert.ok(wait > loop, "the wait is the loop's");
	assert.equal(lines[wait + 1], "done", "the wait ends each round");
	assert.ok(!lines.some((l) => /\btrap\b/.test(l) && l !== LOOP_LINE_20), "no other trap");
	assert.ok(!lines.some((l) => l.trim() === "sleep 2"), "no 2 s wait");
});

test("the wake sends no bind and no restart of kwlook", { skip }, async (t) => {
	// The image runs the 20 s loop itself: the page has no start to bind a copy of look.sh or restart kwlook.
	for (const gone of ["lookLoopStart", "LOOK_LOOP_START", "startLookLoop"]) assert.ok(!(gone in lookLoop), gone);
	for (const no of ["mount", "setprop", "ctl.restart", "look20"]) assert.ok(!LOOK_LOOP_WAKE.includes(no), no);
	const src = readFileSync(new URL("../src/android-look-loop.ts", import.meta.url), "utf8");
	for (const no of ["mount --bind", "ctl.restart", "look20.sh"]) assert.ok(!src.includes(no), no);
	// Run against no kwlook, a kwlook without the trap and one with it: neither stand-in is called.
	const g = guest(t);
	const loop = spawn("/bin/sh", ["-c", "trap '' USR1; while :; do sleep 0.05; done"], { stdio: "ignore" });
	t.after(() => loop.kill("SIGKILL"));
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(g.run(lookLoopWake(g.paths)).code, 0);
	g.kwlook(loop.pid!, CGT_2S);
	assert.equal(g.run(lookLoopWake(g.paths)).code, 0);
	g.kwlook(loop.pid!, CGT_20S);
	assert.equal(g.run(lookLoopWake(g.paths)).code, 0);
	assert.equal(g.log("mount.log"), "", "no bind");
	assert.equal(g.log("setprop.log"), "", "no ctl.restart kwlook");
});

test("wake: a second USR1 0.3 s after the first, for a wake that came between the loop's test and its wait", { skip }, async (t) => {
	assert.ok(LOOK_LOOP_WAKE.includes("sleep 0.3"));
	const g = guest(t, { realSleep: true });
	const count = path.join(g.dir, "count");
	// A loop with the trap that counts its wakes: two signals 0.3 s apart are two wakes, not one.
	const loop = spawn("/bin/sh", ["-c", `n=0; trap 'n=$((n + 1)); echo $n > "${count}"' USR1; while :; do sleep 0.05; done`], { stdio: "ignore" });
	t.after(() => loop.kill("SIGKILL"));
	await new Promise((r) => setTimeout(r, 300));
	g.kwlook(loop.pid!, CGT_20S);
	const t0 = performance.now();
	assert.deepEqual(g.run(lookLoopWake(g.paths)), { code: 0, out: `woke the 20 s look loop (pid ${loop.pid})\n`, err: "" });
	assert.ok(performance.now() - t0 >= 280, "the second one 0.3 s later");
	for (let i = 0; i < 100 && (!existsSync(count) || readFileSync(count, "utf8") !== "2\n"); i++) await new Promise((r) => setTimeout(r, 20));
	assert.equal(readFileSync(count, "utf8"), "2\n");
});

test("the wake still sends USR1 to a kwlook that traps it", { skip }, async (t) => {
	const g = guest(t);
	const woke = path.join(g.dir, "woke");
	// A loop with the trap, as the 20 s loop's: USR1 ends its wait.
	const loop = spawn("/bin/sh", ["-c", `trap 'echo woke > "${woke}"; exit 0' USR1; while :; do sleep 0.05; done`], { stdio: "ignore", env: { ...process.env } });
	t.after(() => loop.kill("SIGKILL"));
	await new Promise((r) => setTimeout(r, 300));
	g.kwlook(loop.pid!, CGT_2S);
	assert.deepEqual(g.run(lookLoopWake(g.paths)),
		{ code: 0, out: `no 20 s look loop to wake (kwlook running, pid ${loop.pid}): the look service sees the night mode at its next check\n`, err: "" });
	await new Promise((r) => setTimeout(r, 200));
	assert.ok(!existsSync(woke), "the 2 s loop (USR1 not caught: it would end it) gets no signal");
	g.kwlook(loop.pid!, CGT_20S);
	assert.deepEqual(g.run(lookLoopWake(g.paths)), { code: 0, out: `woke the 20 s look loop (pid ${loop.pid})\n`, err: "" });
	for (let i = 0; i < 100 && !existsSync(woke); i++) await new Promise((r) => setTimeout(r, 20));
	assert.equal(readFileSync(woke, "utf8"), "woke\n");
	const none = guest(t);
	assert.deepEqual(none.run(lookLoopWake(none.paths)),
		{ code: 0, out: "no 20 s look loop to wake (kwlook not started, pid none): the look service sees the night mode at its next check\n", err: "" });
});

/**
 * The 20 s loop's two lines (LOOP_LINE_20, SLEEP_LINE_20, with the real 20 s sleep) around a body that logs each
 * check to `log` and ends after the third; with BUSY set, the first check stays busy (foreground sleeps, as look.sh's
 * commands are) until the file `go` exists, having made the file `busy`. A process group of its own.
 */
function waitLoop(t: { after: (f: () => void) => void }, busy: boolean) {
	const dir = mkdtempSync(path.join(tmpdir(), "look-wait-"));
	const log = path.join(dir, "log"), go = path.join(dir, "go"), busyFile = path.join(dir, "busy");
	const script = [
		"n=0",
		LOOP_LINE_20,
		`\tn=$((n + 1)); echo "check $n" >> '${log}'`,
		"\t[ $n -lt 3 ] || exit 0",
		`\t[ -z "$BUSY" ] || [ $n != 1 ] || { : > '${busyFile}'; until [ -e '${go}' ]; do sleep 0.05; done; }`,
		SLEEP_LINE_20,
		"done",
	].join("\n");
	const sh = spawn("/bin/sh", ["-c", script], { stdio: "ignore", detached: true, env: { ...process.env, ...(busy ? { BUSY: "1" } : {}) } });
	t.after(() => {
		try { process.kill(-sh.pid!, "SIGKILL"); } catch { /* ended */ }
		rmSync(dir, { recursive: true, force: true });
	});
	const checks = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").length : 0);
	/** The shell's `sleep` children (pgrep -P). */
	const sleeps = () => spawnSync("pgrep", ["-P", String(sh.pid), "sleep"], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean);
	const until = async (ok: () => boolean, ms = 3000) => {
		const t0 = performance.now();
		while (!ok() && performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 10));
		return ok();
	};
	return { sh, checks, sleeps, until, go, busyFile };
}

test("the 20 s loop's wait: a wake during it ends it at once, and the next round has one sleep, a new one", { skip }, async (t) => {
	const c = waitLoop(t, false);
	assert.ok(await c.until(() => c.checks() === 1 && c.sleeps().length === 1), "in the first wait");
	const [first] = c.sleeps();
	const t0 = performance.now();
	process.kill(c.sh.pid!, "SIGUSR1");
	assert.ok(await c.until(() => c.checks() === 2), "the second check");
	assert.ok(performance.now() - t0 < 1000, `at once: ${Math.round(performance.now() - t0)} ms`);
	assert.ok(await c.until(() => c.sleeps().length === 1 && c.sleeps()[0] !== first), "the cut sleep killed and reaped; the new round's sleep");
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(c.checks(), 2, "the new round waits");
	assert.equal(c.sleeps().length, 1);
});

test("the 20 s loop's wait: a wake while the loop is busy skips the next wait once", { skip }, async (t) => {
	const c = waitLoop(t, true);
	assert.ok(await c.until(() => existsSync(c.busyFile)), "busy in the first check");
	process.kill(c.sh.pid!, "SIGUSR1");
	await new Promise((r) => setTimeout(r, 200));
	writeFileSync(c.go, "");
	const t0 = performance.now();
	assert.ok(await c.until(() => c.checks() === 2), "the second check");
	assert.ok(performance.now() - t0 < 1000, `no 20 s wait: ${Math.round(performance.now() - t0)} ms`);
	assert.ok(await c.until(() => c.sleeps().length === 1), "the round after waits again");
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(c.checks(), 2);
});

test("nightThenWake: the wake after a night mode that was set, none after one that was not; the set's answer stands", async () => {
	const order: string[] = [];
	const send = nightThenWake(async (mode) => { order.push(`set ${mode}`); return mode === "yes" ? "" : "refused"; }, async () => void order.push("wake"));
	assert.equal(await send("yes"), "");
	assert.equal(await send("no"), "refused");
	assert.deepEqual(order, ["set yes", "wake", "set no"]);
	const failing = nightThenWake(async () => "", () => Promise.reject(new Error("no answer")));
	assert.equal(await failing("yes"), "", "a wake that fails does not fail the set");
});

/** A fake machine: each exec() answered by `answer` (never, when it gives undefined); its calls recorded. */
function fakeVm(answer: (cmd: string) => Partial<ExecResult> | undefined) {
	const calls: Array<{ file: string; args: string[]; signal?: AbortSignal }> = [];
	const vm = {
		exec(file: string, args: string[], opts?: { signal?: AbortSignal }) {
			calls.push({ file, args, signal: opts?.signal });
			const a = answer(args[1] ?? "");
			if (!a) return new Promise<never>((_, reject) => opts?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
			return Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls };
}

test("wakeLookLoop: the wake through the exec path, its answer as one line; a mute guest says why", async () => {
	const ok = fakeVm(() => ({ stdout: "woke the 20 s look loop (pid 9)\n" }));
	assert.deepEqual(await wakeLookLoop(ok.vm, 200), { ok: true, line: "woke the 20 s look loop (pid 9)" });
	assert.deepEqual(ok.calls.map((c) => [c.file, ...c.args]), [["sh", "-c", LOOK_LOOP_WAKE]]);
	assert.deepEqual(await wakeLookLoop(fakeVm(() => ({ exitCode: 1, stderr: "kill: 9: No such process\n" })).vm, 200),
		{ ok: false, line: "the look service was not woken (kill: 9: No such process)" });
	assert.deepEqual(await wakeLookLoop(fakeVm(() => undefined).vm, 50), { ok: false, line: "the look service was not woken: no answer within 0.05 s" });
});
