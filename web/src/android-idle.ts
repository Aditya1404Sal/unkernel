// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the page does for an idle phone, once per wake (a boot's completion, a restore's wake, a Load): it closes the
// background processes the wake started (`am kill-all`: cached and background processes only, never the app in front,
// the launcher or SystemUI), and sets Android's three animation scales to 0.5 when the visitor has not chosen one (the
// setting is unset or exactly 1.0). Both are idempotent: a second run closes nothing more and sets nothing. Each
// command goes through the exec path with its limit; a failure is a line for the host log, never thrown.
import type { KernelHandle } from "../../js/core/instance.ts";
import { execWithin } from "./android-manifest.ts";

export const KILL_ALL = ["am", "kill-all"] as const;
export const ANIMATION_SCALES = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"] as const;
export const SCALE_TO = "0.5";
/** The longest wait for one command (ms). */
const EXEC_MS = 10000;

/** True when a scale's `settings get` answer is the image's own (unset, or 1.0 as Android writes it or without the point). */
export const isDefaultScale = (answer: string): boolean => ["null", "1.0", "1"].includes(answer.trim());

/** One command through the exec path: its stdout, or the line that says why it failed. */
async function run(vm: KernelHandle, file: string, args: string[]): Promise<{ out: string } | { fail: string }> {
	const what = [file, ...args].join(" ");
	try {
		const r = await execWithin(vm, EXEC_MS, file, args);
		if (r.exitCode === 0) return { out: r.stdout };
		return { fail: `${what} failed (${`${r.stdout}${r.stderr}`.trim().split("\n").join("; ") || `exit ${r.exitCode}`})` };
	} catch (e) {
		return { fail: `${what} failed: ${(e as Error)?.message ?? e}` };
	}
}

/**
 * The idle tweaks. `installing` says which file's install the page runs (android-apk.ts installing()): the background
 * kill is left out while one runs, and the lines say so. Resolves to the lines for the host log; never rejects.
 */
export async function idlePhone(vm: KernelHandle, installing: () => string | undefined = () => undefined): Promise<string[]> {
	const lines: string[] = [];
	const busy = installing();
	if (busy) lines.push(`background apps left open: ${busy} is installing`);
	else {
		const k = await run(vm, KILL_ALL[0], [KILL_ALL[1]]);
		lines.push("fail" in k ? k.fail : "background apps closed");
	}
	for (const name of ANIMATION_SCALES) {
		const got = await run(vm, "settings", ["get", "global", name]);
		if ("fail" in got) { lines.push(got.fail); continue; }
		if (!isDefaultScale(got.out)) { lines.push(`${name} is ${got.out.trim()}: kept`); continue; }
		const put = await run(vm, "settings", ["put", "global", name, SCALE_TO]);
		lines.push("fail" in put ? put.fail : `${name} set to ${SCALE_TO}`);
	}
	return lines;
}
