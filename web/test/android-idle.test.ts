// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the idle phone's tweaks (src/android-idle.ts) against a fake machine: the scales set only when unset or
// 1.0; the six apps the wake starts closed by name after Android's broadcasts are idle (never `am kill-all`), and left
// open while a page install runs; failures as lines, never thrown; the order of a wake's tweaks (wakeTweaks); and, by
// source checks, how android.ts wires them (a boot, a restore's wake, the night mode's send, the saves' wait).
//
//   node --test web/test/android-idle.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { WAKE_APPS, closeWakeApps, isDefaultScale, setScales, wakeTweaks } from "../src/android-idle.ts";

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
const KILLS = ["com.android.settings", "ws.xsoh.etar", "com.google.android.gms", "com.android.deskclock", "org.lineageos.lineageparts", "com.android.providers.calendar"]
	.map((p) => `am kill ${p}`);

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

test("the six apps the wake starts, by package: the 'cached, wake' rows of memory-trim-report.md", () => {
	assert.deepEqual([...WAKE_APPS], [
		"com.android.settings", // Settings
		"ws.xsoh.etar", // Etar
		"com.google.android.gms", // gms:persistent (microG's main process is perceptible, so am kill leaves it)
		"com.android.deskclock", // DeskClock
		"org.lineageos.lineageparts", // LineageParts
		"com.android.providers.calendar", // CalendarProvider
	]);
});

test("closeWakeApps: Android's broadcasts idle first, then am kill for each of the six by name; never am kill-all", async () => {
	const f = fakeVm((c) => (c === IDLE ? { stdout: "All broadcast queues are idle!\n" } : {}));
	const lines = await closeWakeApps(f.vm);
	assert.deepEqual(f.calls, [IDLE, ...KILLS]);
	assert.ok(!f.calls.some((c) => c.includes("kill-all")));
	assert.deepEqual(lines, [`the wake's apps closed: ${WAKE_APPS.join(", ")}`]);
});

test("closeWakeApps: a wait-for-broadcast-idle that is missing, or past its limit, says which, and the kills run anyway", async () => {
	const missing = fakeVm((c) => (c === IDLE ? { exitCode: 255, stderr: "Unknown command: wait-for-broadcast-idle\n" } : {}));
	assert.deepEqual(await closeWakeApps(missing.vm), [
		"am wait-for-broadcast-idle failed (Unknown command: wait-for-broadcast-idle): closing the wake's apps anyway",
		`the wake's apps closed: ${WAKE_APPS.join(", ")}`,
	]);
	assert.deepEqual(missing.calls, [IDLE, ...KILLS]);
	const late = fakeVm((c) => (c === IDLE ? undefined : {}));
	const t0 = performance.now();
	assert.deepEqual(await closeWakeApps(late.vm, () => undefined, 50), [
		"am wait-for-broadcast-idle failed: no answer within 0.05 s: closing the wake's apps anyway",
		`the wake's apps closed: ${WAKE_APPS.join(", ")}`,
	]);
	assert.ok(performance.now() - t0 < 2000, "the limit holds");
	assert.deepEqual(late.calls, [IDLE, ...KILLS]);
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

test("closeWakeApps: a failed kill is a line; the other five still run, none retried", async () => {
	const f = fakeVm((c) => (c === KILLS[2] ? { exitCode: 1, stderr: "boom\n" } : c === KILLS[4] ? new Error("gone") : {}));
	const lines = await closeWakeApps(f.vm);
	assert.deepEqual(lines, [
		"am kill com.google.android.gms failed (boom)",
		"am kill org.lineageos.lineageparts failed: gone",
		"the wake's apps closed: com.android.settings, ws.xsoh.etar, com.android.deskclock, com.android.providers.calendar",
	]);
	assert.deepEqual(f.calls, [IDLE, ...KILLS]);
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

test("android.ts wires the wake's tweaks: once per wake, the kills after the screen check, the wake after each night mode set, and every save waits for them", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const body = (from: string) => {
		const at = src.indexOf(from);
		assert.ok(at >= 0, from);
		return src.slice(at, src.indexOf("\n}\n", at));
	};
	// The steps: the look service's start then the night mode, the scales, the kills (left out during a page install).
	const tweak = body("function tweak(");
	for (const want of ["tweaks = wakeTweaks({", "look: () => lookLoop(vm),", "night: () => applyNight(vm),", "scales: () => setScales(vm)",
		"close: () => closeWakeApps(vm, () => apk.installing())", "}, screen);"]) assert.ok(tweak.includes(want), want);
	// A boot: at its completion, with no screen check. A restore (a set's, a Continue, a Load, a received phone): in its
	// wake's callback, the kills after the screen check, passed or not.
	assert.ok(src.includes("onBoot.push(() => apk.ready(vm), () => tweak(vm, Promise.resolve()))"));
	assert.ok(src.includes("void wakeRestored(vm, from, screen).then(() => checkScreen(vm, start)).finally(screened)"));
	assert.ok(body("async function wakeRestored(").includes("tweak(vm, screen);"));
	assert.equal(src.split("tweak(vm, ").length - 1, 2, "nothing else runs them");
	assert.ok(!src.includes("kill-all") && !src.includes("idlePhone") && !src.includes("IDLE_AFTER_MS"));
	// The night mode's send: set, then the look service's wake.
	assert.ok(src.includes("new NightMode(nightThenWake((mode) => setNight(nightVm!, mode), () => lookWake(nightVm!)))"));
	// Save snapshot, Save my phone's copy and its save (a Download's and a Share's too): the tweaks, then the night chain.
	assert.equal(src.split("await night.hold();").length - 1, 3);
	assert.equal(src.match(/await tweaks;\n\s*await night\.hold\(\);/g)?.length, 3);
	// A save whose night mode is not the look reported wakes the look service before its refusal.
	assert.ok(body("const saveContext = ").includes("wakeLook: () => (nightVm ? lookWake(nightVm) : Promise.resolve()),"));
});
