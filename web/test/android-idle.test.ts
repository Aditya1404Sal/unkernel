// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the idle phone's tweaks (src/android-idle.ts) against a fake machine: the scales set only when unset or
// 1.0; the six apps the wake starts closed after Android's broadcasts are idle (five by package with `am kill`, microG's
// gms:persistent by its pid only when it is cached; never `am kill-all`, never `am kill` of microG), and left open while
// a page install runs; failures as lines, never thrown; the order of a wake's tweaks (wakeTweaks) and a Save's wait for
// them (WakeWait); microG's kill script in a real shell; and, by source checks, how android.ts wires them (a boot, a
// restore's wake, the night mode's send, the saves' wait and its status line).
//
//   node --test web/test/android-idle.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { CLOSE_GMS_PERSISTENT, GMS_PERSISTENT, WAKE_APPS, WakeWait, closeCached, closeWakeApps, isDefaultScale, setScales, wakeTweaks } from "../src/android-idle.ts";
import { SAVE_WAITS_WAKE } from "../src/wasmdroid-text.ts";

/**
 * A fake machine: each exec() answered by `answer` (its command line): an answer, an Error (rejected), or undefined (no
 * answer until the call's signal aborts). Its calls recorded as command lines.
 */
function fakeVm(answer: (cmd: string) => Partial<ExecResult> | Error | undefined) {
	const calls: string[] = [];
	const vm = {
		exec(file: string, args: string[], opts?: { signal?: AbortSignal }) {
			const cmd = [file, ...args].join(" ");
			calls.push(cmd);
			const a = answer(cmd);
			if (a === undefined) return new Promise<never>((_, reject) => opts?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
			return a instanceof Error ? Promise.reject(a) : Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls };
}
const SCALES = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"];
const get = (n: string) => `settings get global ${n}`;
const put = (n: string) => `settings put global ${n} 0.5`;
const IDLE = "am wait-for-broadcast-idle";
const KILLS = ["com.android.settings", "ws.xsoh.etar", "com.android.deskclock", "org.lineageos.lineageparts", "com.android.providers.calendar"]
	.map((p) => `am kill ${p}`);
const GMS = `sh -c ${CLOSE_GMS_PERSISTENT}`;
const FIVE = "com.android.settings, ws.xsoh.etar, com.android.deskclock, org.lineageos.lineageparts, com.android.providers.calendar";

test("isDefaultScale: unset, 1.0 and 1 only", () => {
	for (const a of ["null", "null\n", "1.0", "1.0\n", "1"]) assert.equal(isDefaultScale(a), true, a);
	for (const a of ["0.5", "0", "1.5", "2.0", "", "1.00"]) assert.equal(isDefaultScale(a), false, a);
});

test("setScales: unset and 1.0 scales are set to 0.5, and nothing else runs", async () => {
	const f = fakeVm((c) => (c === get(SCALES[0]!) ? { stdout: "null\n" } : c === get(SCALES[1]!) ? { stdout: "1.0\n" } : { stdout: "1\n" }));
	const lines = await setScales(f.vm);
	assert.deepEqual(f.calls, SCALES.flatMap((n) => [get(n), put(n)]));
	assert.deepEqual(lines, SCALES.map((n) => `${n} set to 0.5`));
});

test("setScales: a visitor's own scale stays: no put for 0.5, 0, 2.0", async () => {
	const f = fakeVm((c) => ({ stdout: c === get(SCALES[0]!) ? "0.5\n" : c === get(SCALES[1]!) ? "0\n" : "2.0\n" }));
	const lines = await setScales(f.vm);
	assert.deepEqual(f.calls, SCALES.map(get));
	assert.ok(lines.every((l) => l.endsWith(": kept")));
});

test("setScales: idempotent, a second run on a phone already at 0.5 changes nothing", async () => {
	const f = fakeVm(() => ({ stdout: "0.5\n" }));
	await setScales(f.vm);
	await setScales(f.vm);
	assert.equal(f.calls.filter((c) => c.startsWith("settings put")).length, 0);
});

test("setScales: a non-zero exit or a throw is a line, never thrown; the rest still run, none retried", async () => {
	const f = fakeVm((c) => (c === get(SCALES[0]!) ? new Error("no answer") : c === put(SCALES[1]!) ? { exitCode: 255 } : { stdout: "null\n" }));
	const lines = await setScales(f.vm);
	assert.deepEqual(lines, [
		"settings get global window_animation_scale failed: no answer",
		"settings put global transition_animation_scale 0.5 failed (exit 255)",
		"animator_duration_scale set to 0.5",
	]);
	assert.equal(f.calls.length, 1 + 2 + 2);
});

test("the six apps the wake starts (the 'cached, wake' rows of memory-trim-report.md): five by package, microG's gms:persistent by its process", () => {
	assert.deepEqual([...WAKE_APPS], [
		"com.android.settings", // Settings
		"ws.xsoh.etar", // Etar
		"com.android.deskclock", // DeskClock
		"org.lineageos.lineageparts", // LineageParts
		"com.android.providers.calendar", // CalendarProvider
	]);
	assert.equal(GMS_PERSISTENT, "com.google.android.gms:persistent");
});

test("microG's gms:persistent is closed by its pid, only when its oom_score_adj is 900 or more (cached): the command, pinned", () => {
	assert.equal(CLOSE_GMS_PERSISTENT, closeCached(GMS_PERSISTENT));
	assert.equal(CLOSE_GMS_PERSISTENT, [
		"n='com.google.android.gms:persistent'",
		"set -- $(pidof \"$n\")",
		`[ $# -gt 0 ] || { echo "$n is not running"; exit 0; }`,
		"for p; do",
		"\ta=$(cat '/proc'/\"$p\"/oom_score_adj 2>/dev/null)",
		`\tif [ -n "$a" ] && [ "$a" -ge 900 ] 2>/dev/null; then`,
		`\t\tkill -9 "$p" && echo "closed $n (pid $p, oom_score_adj $a)" || exit`,
		"\telse",
		`\t\techo "left $n open (pid $p, oom_score_adj \${a:-gone}): not cached"`,
		"\tfi",
		"done",
	].join("\n"));
	assert.ok(!CLOSE_GMS_PERSISTENT.includes("am kill"), "never am kill of microG's package: it would close the visitor's apps that loaded microG's code");
});

/** microG's kill script in a real shell: a stand-in pidof that names `pids`, a /proc of its own with `adj` per pid. */
function gmsShell(t: { after: (f: () => void) => void }, pids: number[], adj: Record<number, string>) {
	const dir = mkdtempSync(path.join(tmpdir(), "gms-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const bin = path.join(dir, "bin"), proc = path.join(dir, "proc");
	mkdirSync(bin);
	writeFileSync(path.join(bin, "pidof"), `#!/bin/sh\n[ "$1" = '${GMS_PERSISTENT}' ] || exit 1\n${pids.length ? `echo ${pids.join(" ")}` : "exit 1"}\n`, { mode: 0o755 });
	for (const [pid, a] of Object.entries(adj)) {
		mkdirSync(path.join(proc, pid), { recursive: true });
		writeFileSync(path.join(proc, pid, "oom_score_adj"), `${a}\n`);
	}
	const r = spawnSync("/bin/sh", ["-c", closeCached(GMS_PERSISTENT, proc)], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
	return { code: r.status, out: r.stdout, err: r.stderr };
}
/** A process to stand in for gms:persistent, and whether it still runs. */
function standIn(t: { after: (f: () => void) => void }) {
	const p = spawn("/bin/sh", ["-c", "sleep 30"], { stdio: "ignore" });
	t.after(() => p.kill("SIGKILL"));
	let ended = false;
	p.on("exit", () => (ended = true));
	return { pid: p.pid!, ended: () => ended };
}

test("microG's kill script, run: a cached gms:persistent (900 or more) is killed; a missing one, one with adj under 900 or no adj left are not", { skip: process.platform === "win32" }, async (t) => {
	const cached = standIn(t);
	assert.deepEqual(gmsShell(t, [cached.pid], { [cached.pid]: "905" }), { code: 0, out: `closed ${GMS_PERSISTENT} (pid ${cached.pid}, oom_score_adj 905)\n`, err: "" });
	for (let i = 0; i < 100 && !cached.ended(); i++) await new Promise((r) => setTimeout(r, 20));
	assert.ok(cached.ended(), "SIGKILL");
	const busy = standIn(t);
	assert.deepEqual(gmsShell(t, [busy.pid], { [busy.pid]: "899" }), { code: 0, out: `left ${GMS_PERSISTENT} open (pid ${busy.pid}, oom_score_adj 899): not cached\n`, err: "" });
	assert.deepEqual(gmsShell(t, [busy.pid], {}), { code: 0, out: `left ${GMS_PERSISTENT} open (pid ${busy.pid}, oom_score_adj gone): not cached\n`, err: "" });
	assert.deepEqual(gmsShell(t, [busy.pid], { [busy.pid]: "-800" }), { code: 0, out: `left ${GMS_PERSISTENT} open (pid ${busy.pid}, oom_score_adj -800): not cached\n`, err: "" });
	await new Promise((r) => setTimeout(r, 100));
	assert.equal(busy.ended(), false, "never signalled");
	assert.deepEqual(gmsShell(t, [], {}), { code: 0, out: `${GMS_PERSISTENT} is not running\n`, err: "" });
});

test("closeWakeApps: Android's broadcasts idle first, then am kill for each of the five by package, then microG's cached gms:persistent by pid; never am kill-all, never am kill of microG", async () => {
	const f = fakeVm((c) => (c === IDLE ? { stdout: "All broadcast queues are idle!\n" } : c === GMS ? { stdout: `closed ${GMS_PERSISTENT} (pid 11295, oom_score_adj 905)\n` } : {}));
	const lines = await closeWakeApps(f.vm);
	assert.deepEqual(f.calls, [IDLE, ...KILLS, GMS]);
	assert.ok(!f.calls.some((c) => c.includes("kill-all") || c === "am kill com.google.android.gms"));
	assert.deepEqual(lines, [`the wake's apps closed: ${FIVE}`, `closed ${GMS_PERSISTENT} (pid 11295, oom_score_adj 905)`]);
});

test("closeWakeApps: a wait-for-broadcast-idle that is missing, or past its limit, says which, and the kills run anyway", async () => {
	const missing = fakeVm((c) => (c === IDLE ? { exitCode: 255, stderr: "Unknown command: wait-for-broadcast-idle\n" } : {}));
	assert.deepEqual(await closeWakeApps(missing.vm), [
		"am wait-for-broadcast-idle failed (Unknown command: wait-for-broadcast-idle): closing the wake's apps anyway",
		`the wake's apps closed: ${FIVE}`,
	]);
	assert.deepEqual(missing.calls, [IDLE, ...KILLS, GMS]);
	const late = fakeVm((c) => (c === IDLE ? undefined : {}));
	const t0 = performance.now();
	assert.deepEqual(await closeWakeApps(late.vm, () => undefined, 50), [
		"am wait-for-broadcast-idle failed: no answer within 0.05 s: closing the wake's apps anyway",
		`the wake's apps closed: ${FIVE}`,
	]);
	assert.ok(performance.now() - t0 < 2000, "the limit holds");
	assert.deepEqual(late.calls, [IDLE, ...KILLS, GMS]);
});

test("closeWakeApps: an install the page runs (when the broadcasts are idle) leaves the six open for this wake", async () => {
	let installing: string | undefined;
	const f = fakeVm((c) => {
		if (c === IDLE) installing = "game.apk";
		return {};
	});
	assert.deepEqual(await closeWakeApps(f.vm, () => installing), ["the wake's apps left open for this wake: game.apk is installing"]);
	assert.deepEqual(f.calls, [IDLE], "no kill");
});

test("closeWakeApps: a failed kill is a line; the others still run, none retried", async () => {
	const f = fakeVm((c) => (c === KILLS[2] ? { exitCode: 1, stderr: "boom\n" } : c === KILLS[3] ? new Error("gone") : c === GMS ? { exitCode: 1, stderr: "kill: 11295: Operation not permitted\n" } : {}));
	const lines = await closeWakeApps(f.vm);
	assert.deepEqual(lines, [
		"am kill com.android.deskclock failed (boom)",
		"am kill org.lineageos.lineageparts failed: gone",
		"the wake's apps closed: com.android.settings, ws.xsoh.etar, com.android.providers.calendar",
		`closing ${GMS_PERSISTENT} failed (kill: 11295: Operation not permitted)`,
	]);
	assert.deepEqual(f.calls, [IDLE, ...KILLS, GMS]);
});

/** A step that records its start and end in `order`, and ends when the test says (`end`). */
function step(order: string[], name: string) {
	let end!: () => void;
	const done = new Promise<void>((r) => (end = r));
	return { run: () => { order.push(`${name} start`); return done.then(() => void order.push(`${name} end`)); }, end };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("wakeTweaks: the scales at once; the night mode only after the look service's start; the kills only after the screen check; ends when all have", async () => {
	const order: string[] = [];
	const look = step(order, "look"), night = step(order, "night"), scales = step(order, "scales"), close = step(order, "close");
	let screened!: () => void;
	const screen = new Promise<void>((r) => (screened = r));
	let ended = false;
	const all = wakeTweaks({ look: look.run, night: night.run, scales: scales.run, close: close.run }, screen).then(() => void (ended = true));
	await tick();
	assert.deepEqual(order, ["look start", "scales start"], "the start and the scales at once; no night mode, no kill yet");
	scales.end();
	look.end();
	await tick();
	assert.deepEqual(order.slice(2), ["scales end", "look end", "night start"], "the night mode after the start");
	night.end();
	await tick();
	assert.ok(!order.includes("close start") && !ended, "no kill before the screen check has ended");
	screened();
	await tick();
	assert.equal(order.at(-1), "close start");
	assert.equal(ended, false);
	close.end();
	await all;
	assert.equal(ended, true);
});

test("wakeTweaks: a screen check that failed still lets the kills run; a failed step does not reject", async () => {
	const order: string[] = [];
	await wakeTweaks({
		look: () => Promise.reject(new Error("look")),
		night: async () => void order.push("night"),
		scales: () => Promise.reject(new Error("scales")),
		close: async () => void order.push("close"),
	}, Promise.reject(new Error("screen")));
	assert.deepEqual(order.sort(), ["close", "night"]);
});

test("WakeWait: a Save before the wake's callback waits for the tweaks the callback starts; one after them goes at once", async () => {
	const w = new WakeWait();
	assert.equal(w.waiting, false);
	await w.done;
	w.begin(60000);
	assert.equal(w.waiting, true, "from before the wake");
	let saved = false;
	const save = w.done.then(() => void (saved = true));
	await tick();
	assert.equal(saved, false, "the Save waits for the wake");
	let end!: () => void;
	const tweaks = new Promise<void>((r) => (end = r));
	w.run(tweaks);
	await tick();
	assert.equal(saved, false, "the Save waits for the tweaks the callback started");
	assert.equal(w.waiting, true);
	end();
	await save;
	assert.equal(w.waiting, false);
	w.end();
	await w.done;
	assert.equal(w.waiting, false, "the wake's own end after its tweaks changes nothing");
});

test("WakeWait: a wake that ends without its callback, or never calls back, still lets a Save go", async () => {
	const failed = new WakeWait();
	failed.begin(60000);
	failed.end();
	await failed.done;
	assert.equal(failed.waiting, false);
	const mute = new WakeWait();
	mute.begin(30);
	const t0 = performance.now();
	await mute.done;
	assert.ok(performance.now() - t0 < 2000, "the cap");
	assert.equal(mute.waiting, false);
	// Tweaks that start after the cap: a later Save waits for them.
	let end!: () => void;
	mute.run(new Promise<void>((r) => (end = r)));
	assert.equal(mute.waiting, true);
	end();
	await mute.done;
	assert.equal(mute.waiting, false);
});

test("android.ts wires the wake's tweaks: once per wake, the kills after the screen check, the wake after each night mode set, and every save waits for them", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const body = (from: string) => {
		const at = src.indexOf(from);
		assert.ok(at >= 0, from);
		return src.slice(at, src.indexOf("\n}\n", at));
	};
	// The steps: the look service's start then the night mode, the scales, the kills (left out during a page install).
	const tweak = body("function tweak(");
	for (const want of ["tweaks.run(wakeTweaks({", "look: () => lookLoop(vm),", "night: () => applyNight(vm),", "scales: () => setScales(vm)",
		"close: () => closeWakeApps(vm, () => apk.installing())", "}, screen));"]) assert.ok(tweak.includes(want), want);
	// A boot: at its completion, with no screen check. A restore (a set's, a Continue, a Load, a received phone): in its
	// wake's callback, the kills after the screen check, passed or not.
	assert.ok(src.includes("onBoot.push(() => apk.ready(vm), () => tweak(vm, Promise.resolve()))"));
	assert.ok(src.includes("void wakeRestored(vm, from, screen).finally(() => tweaks.end()).then(() => checkScreen(vm, start)).finally(screened)"));
	// A Save waits from before the restore's wake: tweaks pending, with a cap, until the callback's tweaks or the wake's end.
	const restore = body("function running(");
	assert.ok(restore.indexOf("tweaks.begin(WAKE_WAIT_CAP_MS);") > 0 && restore.indexOf("tweaks.begin(WAKE_WAIT_CAP_MS);") < restore.indexOf("void wakeRestored("));
	assert.ok(body("async function wakeRestored(").includes("tweak(vm, screen);"));
	assert.equal(src.split("tweak(vm, ").length - 1, 2, "nothing else runs them");
	assert.ok(!src.includes("kill-all") && !src.includes("idlePhone") && !src.includes("IDLE_AFTER_MS"));
	// The night mode's send: set, then the look service's wake.
	assert.ok(src.includes("new NightMode(nightThenWake((mode) => setNight(nightVm!, mode), () => lookWake(nightVm!)))"));
	// Save snapshot, Save my phone's copy and its save (a Download's and a Share's too): the tweaks, then the night chain;
	// while they wait, the status line save says so (a progress toast).
	assert.equal(src.split("await night.hold();").length - 1, 3);
	assert.equal(src.match(/await waitForTweaks\(\);\n\s*await night\.hold\(\);/g)?.length, 3);
	const wait = body("async function waitForTweaks(");
	assert.ok(wait.includes("if (tweaks.waiting) status(\"save\", `${SAVE_WAITS_WAKE} (${secs()} s)`);") && wait.includes("await tweaks.done;"));
	assert.ok(src.includes("SAVE_WAITS_WAKE") && SAVE_WAITS_WAKE === "waiting for the phone to finish starting");
	// A save whose night mode is not the look reported wakes the look service before its refusal.
	assert.ok(body("const saveContext = ").includes("wakeLook: () => (nightVm ? lookWake(nightVm) : Promise.resolve()),"));
});
