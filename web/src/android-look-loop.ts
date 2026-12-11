// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The wake of the image's look service (kwlook: look.sh checks the night mode every 20 s, a wait that USR1 cuts short),
// sent after each night mode the page sets, only to a kwlook that traps USR1 (an older image's 2 s loop would end).
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { execWithin } from "./android-manifest.ts";

/** Where the wake looks: /proc (the tests pass a folder of their own). */
export interface LookLoopPaths { proc: string }
export const LOOK_LOOP_PATHS: LookLoopPaths = { proc: "/proc" };

/** The 20 s loop's lines the wake needs: the loop sets its USR1 trap first, and its 20 s wait ends at a USR1. */
export const LOOP_LINE_20 = 'trap "woke=1" USR1; while :; do';
export const SLEEP_LINE_20 = '\t[ -n "$woke" ] || { sleep 20 & wait $! || kill $! 2>/dev/null; }; woke=';

/** The longest wait for the wake (ms). */
const WAKE_EXEC_MS = 10000;

const shq = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
/** loop: true when kwlook's process ($p, init's pid) has the 20 s loop's USR1 trap. */
const loopFn = (proc: string) =>
	`loop() { p=$(getprop init.svc_debug_pid.kwlook); c=$(sed -n 's/^SigCgt:[[:space:]]*//p' ${shq(proc)}/\${p:-0}/status 2>/dev/null); [ -n "$c" ] && [ $((0x$c >> 9 & 1)) = 1 ]; }`;

/**
 * The wake (sh -c, as root): USR1 to kwlook's process when it has the 20 s loop's trap, and again 0.3 s later (a wake
 * that lands between the loop's `$woke` test and its `wait` runs its trap before the wait, which then sleeps the whole
 * 20 s; a second one while busy costs one more check); else it says none is there.
 */
export function lookLoopWake(paths: LookLoopPaths = LOOK_LOOP_PATHS): string {
	return [
		loopFn(paths.proc),
		"if loop; then",
		`\tkill -USR1 "$p" || exit`,
		"\tq=$p",
		"\tsleep 0.3",
		`\tloop && kill -USR1 "$p" 2>/dev/null`,
		`\techo "woke the 20 s look loop (pid $q)"`,
		"\texit 0",
		"fi",
		`s=$(getprop init.svc.kwlook)`,
		`echo "no 20 s look loop to wake (kwlook \${s:-not started}, pid \${p:-none}): the look service sees the night mode at its next check"`,
	].join("\n");
}

export const LOOK_LOOP_WAKE = lookLoopWake();

/** What a wake did: whether it ran with exit 0, and its answer (or why it failed) as one line. */
export interface LookLoopRun { ok: boolean; line: string }

/** The look service's 20 s loop woken, after the page set the night mode (LOOK_LOOP_WAKE, within `ms`). Never rejects. */
export function wakeLookLoop(vm: KernelHandle, ms = WAKE_EXEC_MS): Promise<LookLoopRun> {
	return runScript(vm, ms, LOOK_LOOP_WAKE, "the look service was not woken");
}

/**
 * NightMode's send for the page: `set` (setNight), then, once the mode is set, `wake` (wakeLookLoop), one after the
 * other in the night chain. The set's answer stands: a wake that fails does not fail it.
 */
export function nightThenWake<M>(set: (mode: M) => Promise<string>, wake: () => Promise<unknown>): (mode: M) => Promise<string> {
	return async (mode) => {
		const why = await set(mode);
		if (!why) await wake().catch(() => {});
		return why;
	};
}

async function runScript(vm: KernelHandle, ms: number, script: string, failed: string): Promise<LookLoopRun> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "sh", ["-c", script]);
	} catch (e) {
		return { ok: false, line: `${failed}: ${(e as Error)?.message ?? e}` };
	}
	const said = `${r.stdout}${r.stderr}`.trim().split("\n").map((l) => l.trim()).filter(Boolean).join("; ");
	return r.exitCode === 0 ? { ok: true, line: said } : { ok: false, line: `${failed} (${said || `exit ${r.exitCode}`})` };
}
