// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The image's look service (init's kwlook: /usr/lib/kw-android/look.sh) checks Android's night mode every 2 s. The page
// puts it on a 20 s check (startLookLoop) and wakes it whenever the page sets the night mode (wakeLookLoop), so a
// Theme switch applies as fast as before and the idle phone runs the check a tenth as often. Android's own dark theme
// switch (quick settings) applies at the next check, within about 20 s.
//
// The start sed-copies the image's look.sh into root's /data/local/tmp/kw/look20.sh (0700) with two lines changed:
// the loop sets a USR1 trap first, and its `sleep 2` becomes a 20 s wait that USR1 cuts short (a wake while the loop
// is busy skips the next wait). The copy is bound over look.sh (mount --bind, one mount namespace for the exec path,
// init and kwlook) and kwlook is restarted (setprop ctl.restart kwlook), so init keeps owning the one loop: its own
// cgroup, its restarts, provision.sh's `start kwlook` after a fresh boot. The bind lives in the running machine, so a
// save keeps it and a reboot drops it. Each step runs only when it is missing: look.sh that shows the copy is bound
// already; a kwlook whose SigCgt has USR1 (bit 9) runs the 20 s loop, which the image's look.sh never traps. A
// look.sh without exactly one of each line (the image changed) gets no copy, and kwlook keeps its 2 s loop; so does a
// copy that sed did not finish. The wake sends USR1 only to a kwlook that traps it (to the 2 s loop, USR1 would be the
// end), twice 0.3 s apart. A saved phone keeps its copy for good: a later release whose wait line differs finds look.sh
// bound to this copy, which has no `sleep 2` line to change, and leaves that phone on this loop.
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { execWithin } from "./android-manifest.ts";

/** Where the scripts look: the image's look.sh, root's copy, and /proc (the tests pass a folder of their own). */
export interface LookLoopPaths { look: string; copy: string; proc: string }
export const LOOK_LOOP_PATHS: LookLoopPaths = { look: "/usr/lib/kw-android/look.sh", copy: "/data/local/tmp/kw/look20.sh", proc: "/proc" };

/** look.sh's loop line, and the copy's: the wake's trap set first. */
export const LOOP_LINE = "while :; do";
export const LOOP_LINE_20 = 'trap "woke=1" USR1; while :; do';
/** look.sh's wait between two checks, and the copy's: 20 s, cut short by USR1 (the sleep then killed). */
export const SLEEP_LINE = "\tsleep 2";
export const SLEEP_LINE_20 = '\t[ -n "$woke" ] || { sleep 20 & wait $! || kill $! 2>/dev/null; }; woke=';

/** The longest waits for the start (its restart waits up to 10 s for the new loop) and for the wake (ms). */
const START_EXEC_MS = 20000;
const WAKE_EXEC_MS = 10000;

const shq = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
/** A sed s command's regex for the whole line `l`, and its replacement `r`, both literal. */
const sedLine = (l: string, r: string) => `s/^${l.replace(/[\\.*[\]^$/]/g, "\\$&")}$/${r.replace(/[\\&/]/g, "\\$&")}/`;
/** loop: true when kwlook's process ($p, init's pid) has the 20 s loop's USR1 trap. */
const loopFn = (proc: string) =>
	`loop() { p=$(getprop init.svc_debug_pid.kwlook); c=$(sed -n 's/^SigCgt:[[:space:]]*//p' ${shq(proc)}/\${p:-0}/status 2>/dev/null); [ -n "$c" ] && [ $((0x$c >> 9 & 1)) = 1 ]; }`;

/**
 * The start (sh -c, as root): bind the copy over look.sh unless look.sh shows it, then restart a kwlook that runs
 * without the 20 s loop and wait (10 s at most) until the new loop has its trap. A kwlook not running (not started
 * yet after a fresh boot, or stopped) is left as it is: it runs the copy when it starts. Exit 0 with what it found or
 * did; 3: look.sh has not exactly one of each line (nothing changed); 4: the copy was not made whole (sed failed, or it
 * has not as many lines as look.sh) or not bound; 5: no 20 s loop after the restart.
 */
export function lookLoopStart(paths: LookLoopPaths = LOOK_LOOP_PATHS): string {
	return [
		`L=${shq(paths.look)} K=${shq(paths.copy)}`,
		`T=${shq(LOOP_LINE_20)} W=${shq(SLEEP_LINE_20)}`,
		loopFn(paths.proc),
		`if ! grep -qxF "$W" "$L"; then`,
		`\tsed -e ${shq(sedLine(LOOP_LINE, LOOP_LINE_20))} -e ${shq(sedLine(SLEEP_LINE, SLEEP_LINE_20))} "$L" > "$K.new" ||`,
		`\t\t{ rm -f "$K.new"; echo "the 20 s copy of $L was not made: the look service keeps its 2 s loop"; exit 4; }`,
		`\tif [ "$(grep -cxF "$T" "$K.new")" != 1 ] || [ "$(grep -cxF "$W" "$K.new")" != 1 ]; then`,
		`\t\trm -f "$K.new"`,
		`\t\techo "$L has not one 'while :; do' line and one tab-indented 'sleep 2' line (the image changed): the look service keeps its 2 s loop"`,
		"\t\texit 3",
		"\tfi",
		`\t[ $(wc -l < "$K.new") -eq $(wc -l < "$L") ] ||`,
		`\t\t{ rm -f "$K.new"; echo "the 20 s copy of $L has not as many lines as it: the look service keeps its 2 s loop"; exit 4; }`,
		`\tchmod 0700 "$K.new" && mv -f "$K.new" "$K" && mount --bind "$K" "$L" || { echo "the 20 s copy was not bound over $L"; exit 4; }`,
		`\techo "bound the 20 s copy over $L"`,
		"fi",
		"s=$(getprop init.svc.kwlook)",
		`if [ "$s" != running ]; then`,
		`\t[ -n "$s" ] && echo "kwlook is $s: it runs the 20 s loop when it starts" || echo "kwlook has not started yet: it runs the 20 s loop when it starts"`,
		"\texit 0",
		"fi",
		`loop && { echo "the 20 s look loop runs (pid $p)"; exit 0; }`,
		"setprop ctl.restart kwlook",
		"n=0",
		"until loop || [ $n -ge 20 ]; do sleep 0.5; n=$((n + 1)); done",
		`loop || { echo "kwlook was restarted, but runs no 20 s loop after 10 s (kwlook $(getprop init.svc.kwlook), pid \${p:-none})"; exit 5; }`,
		`echo "kwlook restarted: the 20 s look loop runs (pid $p)"`,
	].join("\n");
}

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

export const LOOK_LOOP_START = lookLoopStart();
export const LOOK_LOOP_WAKE = lookLoopWake();

/** What a start or a wake did: whether it ran with exit 0, and its answer (or why it failed) as one line. */
export interface LookLoopRun { ok: boolean; line: string }

/** The look service on its 20 s loop (LOOK_LOOP_START through the exec path, within `ms`). Never rejects. */
export function startLookLoop(vm: KernelHandle, ms = START_EXEC_MS): Promise<LookLoopRun> {
	return runScript(vm, ms, LOOK_LOOP_START, "the 20 s look loop was not started");
}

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
