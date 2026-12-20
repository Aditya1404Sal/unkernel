// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the idle phone's tweaks (src/android-idle.ts) against a fake machine: the scales set only when unset or
// 1.0; failures as lines, never thrown; a wake's tweaks (wakeTweaks: the night mode and the scales, no bind or restart
// of the look service) and a Save's wait for them (WakeWait); that the page closes no app (no `am kill`, `kill -9`,
// `kill-all` or `wait-for-broadcast-idle` in its android modules); and, by source checks, how android.ts wires the
// tweaks (a boot, a restore's wake, the night mode's send, the saves' wait and its status line).
//
//   node --test web/test/android-idle.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { WakeWait, isDefaultScale, setScales, wakeTweaks } from "../src/android-idle.ts";
import { SAVE_WAITS_WAKE } from "../src/wasmdroid-text.ts";

/**
 * A fake machine: each exec() answered by `answer` (its command line): an answer, or an Error (rejected). Its calls
 * recorded as command lines.
 */
function fakeVm(answer: (cmd: string) => Partial<ExecResult> | Error) {
	const calls: string[] = [];
	const vm = {
		exec(file: string, args: string[]) {
			const cmd = [file, ...args].join(" ");
			calls.push(cmd);
			const a = answer(cmd);
			return a instanceof Error ? Promise.reject(a) : Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls };
}
const SCALES = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"];
const get = (n: string) => `settings get global ${n}`;
const put = (n: string) => `settings put global ${n} 0.5`;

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

/** A step that records its start and end in `order`, and ends when the test says (`end`). */
function step(order: string[], name: string) {
	let end!: () => void;
	const done = new Promise<void>((r) => (end = r));
	return { run: () => { order.push(`${name} start`); return done.then(() => void order.push(`${name} end`)); }, end };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("wakeTweaks: the night mode and the scales at once; ends when both have", async () => {
	const order: string[] = [];
	const night = step(order, "night"), scales = step(order, "scales");
	let ended = false;
	const all = wakeTweaks({ night: night.run, scales: scales.run }).then(() => void (ended = true));
	await tick();
	assert.deepEqual(order, ["night start", "scales start"], "both at once");
	scales.end();
	await tick();
	assert.equal(ended, false);
	night.end();
	await all;
	assert.equal(ended, true);
});

test("wakeTweaks: a failed step does not reject, and the other still runs", async () => {
	const order: string[] = [];
	await wakeTweaks({ night: async () => void order.push("night"), scales: () => Promise.reject(new Error("scales")) });
	await wakeTweaks({ night: () => Promise.reject(new Error("night")), scales: async () => void order.push("scales") });
	assert.deepEqual(order, ["night", "scales"]);
});

test("the wake sends no bind and no restart of kwlook", async () => {
	// The image runs the 20 s loop itself: a wake's tweaks are the night mode and the scales, nothing for the look service.
	const order: string[] = [];
	await wakeTweaks({ look: async () => void order.push("look"), night: async () => void order.push("night"), scales: async () => void order.push("scales") } as Parameters<typeof wakeTweaks>[0]);
	assert.deepEqual(order.sort(), ["night", "scales"]);
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	for (const no of ["startLookLoop", "lookLoop(", "facts.lookLoop"]) assert.ok(!src.includes(no), no);
	const at = src.indexOf("function tweak(");
	assert.ok(at >= 0 && !/look/i.test(src.slice(at, src.indexOf("\n}\n", at))), "the wake's tweaks name nothing of the look service");
	for (const f of ["android.ts", "android-idle.ts", "android-look-loop.ts", "android-manifest.ts", "android-gpu.ts"]) {
		const text = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
		for (const no of ["mount --bind", "ctl.restart kwlook", "look20.sh"]) assert.ok(!text.includes(no), `${f}: ${no}`);
	}
});

test("the page closes no app: no am kill, kill -9, kill-all or wait-for-broadcast-idle in its android modules", () => {
	for (const f of ["android.ts", "android-idle.ts", "android-look-loop.ts", "android-manifest.ts", "android-gpu.ts"]) {
		const src = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
		for (const no of ["am kill", "kill -9", "kill-all", "wait-for-broadcast-idle"]) assert.ok(!src.includes(no), `${f}: ${no}`);
	}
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

test("android.ts wires the wake's tweaks: once per wake, the wake after each night mode set, and every save waits for them", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const body = (from: string) => {
		const at = src.indexOf(from);
		assert.ok(at >= 0, from);
		return src.slice(at, src.indexOf("\n}\n", at));
	};
	// The steps: the night mode and the scales.
	const tweak = body("function tweak(");
	for (const want of ["tweaks.run(wakeTweaks({", "night: () => applyNight(vm),", "scales: () => setScales(vm)", "}));"])
		assert.ok(tweak.includes(want), want);
	// A boot: at its completion. A restore (a set's, a Continue, a Load, a received phone): in its wake's callback; the
	// wake's own end releases a Save that waits for it.
	assert.match(src, /onBoot\.push\(\(\) => apk\.ready\(vm\), (?:\(\) => \w+\.ready\(vm(?:, [\w.()]+)?\), )*\(\) => tweak\(vm\)\)/, "after the exec path's other ready hooks");
	assert.ok(src.includes("void wakeRestored(vm, from).finally(() => tweaks.end()).then(() => checkScreen(vm, start)).then(() => fetchPieces(vm))"));
	// A Save waits from before the restore's wake: tweaks pending, with a cap, until the callback's tweaks or the wake's end.
	const restore = body("function running(");
	assert.ok(restore.indexOf("tweaks.begin(WAKE_WAIT_CAP_MS);") > 0 && restore.indexOf("tweaks.begin(WAKE_WAIT_CAP_MS);") < restore.indexOf("void wakeRestored("));
	assert.ok(body("async function wakeRestored(").includes("tweak(vm);"));
	assert.equal(src.split("tweak(vm)").length - 1, 2, "nothing else runs them");
	assert.ok(!src.includes("idlePhone") && !src.includes("IDLE_AFTER_MS") && !src.includes("closeWakeApps"));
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
