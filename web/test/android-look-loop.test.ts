// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the look service's 20 s loop (src/android-look-loop.ts): the copy of the image's look.sh (its sed,
// against the repo's look.sh), the start (bind the copy over look.sh, restart kwlook unless the 20 s loop runs) and the
// wake (USR1 to the 20 s loop only, twice), each run in a real shell on a folder of their own with stand-ins for getprop,
// setprop, mount and sleep; the copy's two changed lines run as a loop of their own; and the page's calls through the
// exec path against a fake machine, and the night mode's send that wakes after a set.
//
//   node --test web/test/android-look-loop.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import {
	LOOK_LOOP_START, LOOK_LOOP_WAKE, LOOP_LINE, LOOP_LINE_20, SLEEP_LINE, SLEEP_LINE_20, lookLoopStart, lookLoopWake, nightThenWake, startLookLoop,
	wakeLookLoop, type LookLoopPaths,
} from "../src/android-look-loop.ts";

/** The repo's look.sh: the image's is this file without its header comment. */
const LOOK_SH = readFileSync(new URL("../../guest/distro/android/rootfs/usr/lib/kw-android/look.sh", import.meta.url), "utf8");
/** SigCgt of the image's look.sh (no USR1 trap) and of the copy's loop (USR1, bit 9, caught), as the spike read them. */
const CGT_2S = "0000004c4801e4ff", CGT_20S = "0000004c4801e6ff";
const skip = process.platform === "win32";
/** This computer's sed, for the stand-in that breaks the copy's sed. */
const SED = skip ? "" : spawnSync("/bin/sh", ["-c", "command -v sed"], { encoding: "utf8" }).stdout.trim();

/**
 * A guest of its own in a folder: look.sh, root's kw folder, /proc, the properties (one file each), and stand-ins for
 * getprop, setprop (ctl.restart kwlook starts pid 1234, its SigCgt the copy's when look.sh shows the 20 s loop, unless
 * `noTrap`), mount (--bind copies the file over, as look.sh then shows it; `mountFails`: exit 1) and sleep (none: the
 * tests do not wait, unless `realSleep`); `sed`: the copy's sed (the one with -e) fails, or loses its last line.
 */
function guest(t: { after: (f: () => void) => void }, look: string, opts: { noTrap?: boolean; mountFails?: boolean; realSleep?: boolean; sed?: "fail" | "cut" } = {}) {
	const dir = mkdtempSync(path.join(tmpdir(), "look-loop-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const bin = path.join(dir, "bin"), props = path.join(dir, "props");
	for (const d of [bin, props, path.join(dir, "kw"), path.join(dir, "proc")]) mkdirSync(d);
	const paths: LookLoopPaths = { look: path.join(dir, "look.sh"), copy: path.join(dir, "kw", "look20.sh"), proc: path.join(dir, "proc") };
	writeFileSync(paths.look, look);
	const tool = (name: string, body: string) => writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
	tool("getprop", `cat '${props}'/"$1" 2>/dev/null; exit 0`);
	tool("setprop", `echo "$*" >> '${dir}/setprop.log'
[ "$1 $2" = "ctl.restart kwlook" ] || exit 0
mkdir -p '${paths.proc}/1234'
c=${CGT_2S}
${opts.noTrap ? "" : `grep -qxF '${SLEEP_LINE_20}' '${paths.look}' && c=${CGT_20S}`}
printf 'Name:\\tsh\\nSigCgt:\\t%s\\n' $c > '${paths.proc}/1234/status'
echo 1234 > '${props}/init.svc_debug_pid.kwlook'`);
	tool("mount", `echo "$*" >> '${dir}/mount.log'; ${opts.mountFails ? "exit 1" : `[ "$1" = --bind ] && cat "$2" > "$3"`}`);
	if (!opts.realSleep) tool("sleep", "exit 0");
	if (opts.sed) tool("sed", `[ "$1" = -e ] || exec '${SED}' "$@"; ${opts.sed === "fail" ? "exit 1" : `'${SED}' "$@" | '${SED}' '$d'`}`);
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

/** The lines of `b` that differ from `a`'s, as [line number, a's, b's] (both the same length). */
function changed(a: string, b: string) {
	const x = a.split("\n"), y = b.split("\n");
	assert.equal(y.length, x.length, "the copy has as many lines as look.sh");
	return x.flatMap((l, i) => (l === y[i] ? [] : [[i + 1, l, y[i]] as const]));
}

test("the image's look.sh has the one loop line and the one tab-indented `sleep 2` the copy changes", () => {
	const lines = LOOK_SH.split("\n");
	assert.equal(lines.filter((l) => l === LOOP_LINE).length, 1);
	assert.equal(lines.filter((l) => l === SLEEP_LINE).length, 1);
	assert.ok(lines.indexOf(SLEEP_LINE) > lines.indexOf(LOOP_LINE), "the sleep is the loop's");
	assert.equal(LOOP_LINE_20, 'trap "woke=1" USR1; while :; do');
	assert.equal(SLEEP_LINE_20, '\t[ -n "$woke" ] || { sleep 20 & wait $! || kill $! 2>/dev/null; }; woke=');
});

test("the start's script names the image's look.sh, root's copy in /data/local/tmp/kw and /proc; the wake's too", () => {
	assert.equal(LOOK_LOOP_START, lookLoopStart());
	assert.equal(LOOK_LOOP_WAKE, lookLoopWake());
	for (const s of ["L='/usr/lib/kw-android/look.sh'", "K='/data/local/tmp/kw/look20.sh'", "'/proc'/"]) assert.ok(LOOK_LOOP_START.includes(s), s);
	assert.ok(LOOK_LOOP_WAKE.includes("'/proc'/"));
	assert.ok(!LOOK_LOOP_WAKE.includes("look.sh"), "the wake changes nothing on disk");
});

test("start on a phone whose kwlook runs the 2 s loop: the copy (0700) is bound over look.sh with its two lines changed, kwlook restarts; again, nothing more", { skip }, (t) => {
	const g = guest(t, LOOK_SH);
	g.kwlook(321, CGT_2S);
	const first = g.run(lookLoopStart(g.paths));
	assert.deepEqual(first, { code: 0, out: `bound the 20 s copy over ${g.paths.look}\nkwlook restarted: the 20 s look loop runs (pid 1234)\n`, err: "" });
	const copy = readFileSync(g.paths.copy, "utf8");
	const at = LOOK_SH.split("\n");
	assert.deepEqual(changed(LOOK_SH, copy), [[at.indexOf(LOOP_LINE) + 1, LOOP_LINE, LOOP_LINE_20], [at.indexOf(SLEEP_LINE) + 1, SLEEP_LINE, SLEEP_LINE_20]]);
	assert.equal(statSync(g.paths.copy).mode & 0o777, 0o700);
	assert.ok(!existsSync(`${g.paths.copy}.new`));
	assert.equal(g.log("mount.log"), `--bind ${g.paths.copy} ${g.paths.look}\n`);
	assert.equal(g.log("setprop.log"), "ctl.restart kwlook\n");
	// A second start (a Continue of this phone's save, a Load): look.sh shows the copy and the 20 s loop runs.
	assert.deepEqual(g.run(lookLoopStart(g.paths)), { code: 0, out: "the 20 s look loop runs (pid 1234)\n", err: "" });
	assert.equal(g.log("mount.log").split("\n").length - 1, 1, "one bind");
	assert.equal(g.log("setprop.log"), "ctl.restart kwlook\n", "one restart");
});

test("start on a saved phone that has the 20 s loop already: no bind, no restart", { skip }, (t) => {
	const g = guest(t, LOOK_SH.replace(`\n${LOOP_LINE}\n`, `\n${LOOP_LINE_20}\n`).replace(`\n${SLEEP_LINE}\n`, `\n${SLEEP_LINE_20}\n`));
	g.kwlook(77, CGT_20S);
	assert.deepEqual(g.run(lookLoopStart(g.paths)), { code: 0, out: "the 20 s look loop runs (pid 77)\n", err: "" });
	assert.equal(g.log("mount.log"), "");
	assert.equal(g.log("setprop.log"), "");
});

test("start before kwlook has started (a fresh boot, provision.sh starts it later): the copy is bound and kwlook is left to start on it", { skip }, (t) => {
	const g = guest(t, LOOK_SH);
	assert.deepEqual(g.run(lookLoopStart(g.paths)),
		{ code: 0, out: `bound the 20 s copy over ${g.paths.look}\nkwlook has not started yet: it runs the 20 s loop when it starts\n`, err: "" });
	assert.equal(g.log("setprop.log"), "");
	g.prop("init.svc.kwlook", "stopped");
	assert.deepEqual(g.run(lookLoopStart(g.paths)), { code: 0, out: "kwlook is stopped: it runs the 20 s loop when it starts\n", err: "" });
	assert.equal(g.log("mount.log").split("\n").length - 1, 1, "one bind");
	assert.equal(g.log("setprop.log"), "", "a stopped kwlook stays stopped");
});

test("start when the image's look.sh changed (a sed that changes nothing): nothing is bound or restarted, and the answer says why", { skip }, (t) => {
	for (const look of [LOOK_SH.replace(`\n${SLEEP_LINE}\n`, "\n\tsleep 3\n"), LOOK_SH.replace(`\n${LOOP_LINE}\n`, "\nwhile true; do\n"), `${LOOK_SH}${SLEEP_LINE}\n`]) {
		const g = guest(t, look);
		g.kwlook(321, CGT_2S);
		const r = g.run(lookLoopStart(g.paths));
		assert.equal(r.code, 3);
		assert.equal(r.out, `${g.paths.look} has not one 'while :; do' line and one tab-indented 'sleep 2' line (the image changed): the look service keeps its 2 s loop\n`);
		assert.equal(g.log("mount.log"), "");
		assert.equal(g.log("setprop.log"), "");
		assert.ok(!existsSync(g.paths.copy) && !existsSync(`${g.paths.copy}.new`), "no copy left");
		assert.equal(readFileSync(g.paths.look, "utf8"), look, "look.sh as it was");
	}
});

test("start whose restart brings no 20 s loop within its wait: exit 5, and why", { skip }, (t) => {
	const g = guest(t, LOOK_SH, { noTrap: true });
	g.kwlook(321, CGT_2S);
	const r = g.run(lookLoopStart(g.paths));
	assert.equal(r.code, 5);
	assert.equal(r.out, `bound the 20 s copy over ${g.paths.look}\nkwlook was restarted, but runs no 20 s loop after 10 s (kwlook running, pid 1234)\n`);
});

test("start whose bind fails: exit 4, nothing restarted", { skip }, (t) => {
	const g = guest(t, LOOK_SH, { mountFails: true });
	g.kwlook(321, CGT_2S);
	assert.deepEqual(g.run(lookLoopStart(g.paths)), { code: 4, out: `the 20 s copy was not bound over ${g.paths.look}\n`, err: "" });
	assert.equal(g.log("mount.log"), `--bind ${g.paths.copy} ${g.paths.look}\n`);
	assert.equal(g.log("setprop.log"), "");
	assert.equal(readFileSync(g.paths.look, "utf8"), LOOK_SH);
});

test("start whose sed fails, or whose copy lost a line the counts do not see (its last `done`): exit 4, no copy, nothing bound", { skip }, (t) => {
	for (const [sed, why] of [["fail", "was not made"], ["cut", "has not as many lines as it"]] as const) {
		const g = guest(t, LOOK_SH, { sed });
		g.kwlook(321, CGT_2S);
		assert.deepEqual(g.run(lookLoopStart(g.paths)),
			{ code: 4, out: `the 20 s copy of ${g.paths.look} ${why}: the look service keeps its 2 s loop\n`, err: "" }, sed);
		assert.ok(!existsSync(g.paths.copy) && !existsSync(`${g.paths.copy}.new`), `${sed}: no copy left`);
		assert.equal(g.log("mount.log"), "");
		assert.equal(g.log("setprop.log"), "");
	}
});

test("wake: a second USR1 0.3 s after the first, for a wake that came between the loop's test and its wait", { skip }, async (t) => {
	assert.ok(LOOK_LOOP_WAKE.includes("sleep 0.3"));
	const g = guest(t, LOOK_SH, { realSleep: true });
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

test("wake: USR1 to kwlook's pid only when it has the 20 s loop's trap; else it says there is none to wake", { skip }, async (t) => {
	const g = guest(t, LOOK_SH);
	const woke = path.join(g.dir, "woke");
	// A loop with the trap, as the copy's: USR1 ends its wait.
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
	const none = guest(t, LOOK_SH);
	assert.deepEqual(none.run(lookLoopWake(none.paths)),
		{ code: 0, out: "no 20 s look loop to wake (kwlook not started, pid none): the look service sees the night mode at its next check\n", err: "" });
});

/**
 * The copy's two changed lines (LOOP_LINE_20, SLEEP_LINE_20, with the real 20 s sleep) around a body that logs each
 * check to `log` and ends after the third; with BUSY set, the first check stays busy (foreground sleeps, as look.sh's
 * commands are) until the file `go` exists, having made the file `busy`. A process group of its own.
 */
function copyLoop(t: { after: (f: () => void) => void }, busy: boolean) {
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

test("the copy's wait: a wake during it ends it at once, and the next round has one sleep, a new one", { skip }, async (t) => {
	const c = copyLoop(t, false);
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

test("the copy's wait: a wake while the loop is busy skips the next wait once", { skip }, async (t) => {
	const c = copyLoop(t, true);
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

test("startLookLoop: the start through the exec path (sh -c), its answer as one line; a failure, a refusal or a mute guest says why", async () => {
	const ok = fakeVm(() => ({ stdout: "bound the 20 s copy over /usr/lib/kw-android/look.sh\nkwlook restarted: the 20 s look loop runs (pid 9)\n" }));
	assert.deepEqual(await startLookLoop(ok.vm, 200), { ok: true, line: "bound the 20 s copy over /usr/lib/kw-android/look.sh; kwlook restarted: the 20 s look loop runs (pid 9)" });
	assert.deepEqual(ok.calls.map((c) => [c.file, ...c.args]), [["sh", "-c", LOOK_LOOP_START]]);
	assert.deepEqual(await startLookLoop(fakeVm(() => ({ exitCode: 3, stdout: "look.sh has not one … line: the look service keeps its 2 s loop\n" })).vm, 200),
		{ ok: false, line: "the 20 s look loop was not started (look.sh has not one … line: the look service keeps its 2 s loop)" });
	assert.deepEqual(await startLookLoop(fakeVm(() => ({ exitCode: 1 })).vm, 200), { ok: false, line: "the 20 s look loop was not started (exit 1)" });
	const mute = fakeVm(() => undefined);
	assert.deepEqual(await startLookLoop(mute.vm, 50), { ok: false, line: "the 20 s look loop was not started: no answer within 0.05 s" });
	assert.equal(mute.calls[0]!.signal?.aborted, true);
});

test("wakeLookLoop: the wake through the exec path, its answer as one line; a mute guest says why", async () => {
	const ok = fakeVm(() => ({ stdout: "woke the 20 s look loop (pid 9)\n" }));
	assert.deepEqual(await wakeLookLoop(ok.vm, 200), { ok: true, line: "woke the 20 s look loop (pid 9)" });
	assert.deepEqual(ok.calls.map((c) => [c.file, ...c.args]), [["sh", "-c", LOOK_LOOP_WAKE]]);
	assert.deepEqual(await wakeLookLoop(fakeVm(() => ({ exitCode: 1, stderr: "kill: 9: No such process\n" })).vm, 200),
		{ ok: false, line: "the look service was not woken (kill: 9: No such process)" });
	assert.deepEqual(await wakeLookLoop(fakeVm(() => undefined).vm, 50), { ok: false, line: "the look service was not woken: no answer within 0.05 s" });
});
