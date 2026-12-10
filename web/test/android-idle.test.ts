// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the idle phone's tweaks (src/android-idle.ts) against a fake machine: the commands, the scales set only
// when unset or 1.0, failures as lines and never thrown, and no background kill while a page install runs.
//
//   node --test web/test/android-idle.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { idlePhone, isDefaultScale } from "../src/android-idle.ts";

/** A fake machine: each exec() answered by `answer` (its command line); its calls recorded as command lines. */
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

test("unset and 1.0 scales are set to 0.5, after am kill-all", async () => {
	const f = fakeVm((c) => (c === get(SCALES[0]!) ? { stdout: "null\n" } : c === get(SCALES[1]!) ? { stdout: "1.0\n" } : { stdout: "1\n" }));
	const lines = await idlePhone(f.vm);
	assert.deepEqual(f.calls, ["am kill-all", ...SCALES.flatMap((n) => [get(n), put(n)])]);
	assert.equal(lines[0], "background apps closed");
	assert.equal(lines.length, 4);
});

test("a visitor's own scale stays: no put for 0.5, 0, 2.0", async () => {
	const f = fakeVm((c) => ({ stdout: c === get(SCALES[0]!) ? "0.5\n" : c === get(SCALES[1]!) ? "0\n" : "2.0\n" }));
	const lines = await idlePhone(f.vm);
	assert.deepEqual(f.calls, ["am kill-all", ...SCALES.map(get)]);
	assert.ok(lines.slice(1).every((l) => l.endsWith(": kept")));
});

test("idempotent: a second run on a phone already at 0.5 changes nothing", async () => {
	const f = fakeVm(() => ({ stdout: "0.5\n" }));
	await idlePhone(f.vm);
	await idlePhone(f.vm);
	assert.equal(f.calls.filter((c) => c.startsWith("settings put")).length, 0);
});

test("a non-zero exit or a throw of any command is a line, never thrown; the rest still run", async () => {
	const f = fakeVm((c) => (c === "am kill-all" ? { exitCode: 1, stderr: "boom\n" } : c === get(SCALES[0]!) ? new Error("no answer") : c === put(SCALES[1]!) ? { exitCode: 255 } : { stdout: "null\n" }));
	const lines = await idlePhone(f.vm);
	assert.equal(lines[0], "am kill-all failed (boom)");
	assert.equal(lines[1], "settings get global window_animation_scale failed: no answer");
	assert.equal(lines[2], "settings put global transition_animation_scale 0.5 failed (exit 255)");
	assert.equal(lines[3], "animator_duration_scale set to 0.5");
	assert.equal(f.calls.length, 1 + 1 + 2 + 2, "no retry of a failed command");
});

test("no am kill-all while an install the page started runs; the scales are still set", async () => {
	const f = fakeVm(() => ({ stdout: "null\n" }));
	const lines = await idlePhone(f.vm, () => "game.apk");
	assert.ok(!f.calls.includes("am kill-all"));
	assert.equal(lines[0], "background apps left open: game.apk is installing");
	assert.equal(f.calls.filter((c) => c.startsWith("settings put")).length, 3);
});
