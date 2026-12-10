// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the page does for an idle phone once per wake (a boot's completion; a restore's wake: a set's, a Continue, a
// Load, a received phone), in wakeTweaks' order. Android's three animation scales go to 0.5 at once when the visitor has
// not chosen one (the setting is unset or exactly 1.0). Once the restored screen's check has ended and Android's
// broadcasts are idle, the six apps the wake starts (its clock step's broadcasts start them; memory-trim-report.md)
// are closed: five by package with `am kill`, which kills only that package's background processes (adj 500 and up);
// microG's gms:persistent by its pid, only when its oom_score_adj is 900 or more (cached), never by `am kill
// com.google.android.gms`, which would also close the visitor's background apps that loaded microG's code. No
// low-memory report follows (`am kill-all` would trigger one). Both are idempotent. Each command goes through the exec
// path with its limit; a failure is a line for the host log, never thrown. WakeWait is what a Save waits for.
import type { KernelHandle } from "../../js/core/instance.ts";
import { execWithin } from "./android-manifest.ts";

/** The packages of five of the six apps the wake starts (Settings, Etar, DeskClock, LineageParts, CalendarProvider). */
export const WAKE_APPS = ["com.android.settings", "ws.xsoh.etar", "com.android.deskclock", "org.lineageos.lineageparts", "com.android.providers.calendar"] as const;
/** The sixth: microG's process, closed by its pid (closeCached). */
export const GMS_PERSISTENT = "com.google.android.gms:persistent";
const shq = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
/**
 * The script (sh -c, as root) that closes the process named `name` (pidof) with SIGKILL when its oom_score_adj is 900
 * or more (cached), and leaves it otherwise: missing, its adj gone, or lower. `proc` is /proc (the tests pass their own).
 */
export function closeCached(name: string, proc = "/proc"): string {
	return [
		`n=${shq(name)}`,
		'set -- $(pidof "$n")',
		'[ $# -gt 0 ] || { echo "$n is not running"; exit 0; }',
		"for p; do",
		`\ta=$(cat ${shq(proc)}/"$p"/oom_score_adj 2>/dev/null)`,
		'\tif [ -n "$a" ] && [ "$a" -ge 900 ] 2>/dev/null; then',
		'\t\tkill -9 "$p" && echo "closed $n (pid $p, oom_score_adj $a)" || exit',
		"\telse",
		'\t\techo "left $n open (pid $p, oom_score_adj ${a:-gone}): not cached"',
		"\tfi",
		"done",
	].join("\n");
}
export const CLOSE_GMS_PERSISTENT = closeCached(GMS_PERSISTENT);
export const ANIMATION_SCALES = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"] as const;
export const SCALE_TO = "0.5";
/** The longest wait for one command, and for Android's broadcasts to go idle before the kills (ms). */
const EXEC_MS = 10000;
const BROADCAST_IDLE_MS = 10000;

/** True when a scale's `settings get` answer is the image's own (unset, or 1.0 as Android writes it or without the point). */
export const isDefaultScale = (answer: string): boolean => ["null", "1.0", "1"].includes(answer.trim());

/** One command through the exec path within `ms`: its stdout, or the line that says why it failed (`what`: its name there). */
async function run(vm: KernelHandle, file: string, args: string[], ms = EXEC_MS, what = [file, ...args].join(" ")): Promise<{ out: string } | { fail: string }> {
	try {
		const r = await execWithin(vm, ms, file, args);
		if (r.exitCode === 0) return { out: r.stdout };
		return { fail: `${what} failed (${`${r.stdout}${r.stderr}`.trim().split("\n").join("; ") || `exit ${r.exitCode}`})` };
	} catch (e) {
		return { fail: `${what} failed: ${(e as Error)?.message ?? e}` };
	}
}

/** The animation scales at 0.5 where the visitor has not chosen one. Resolves to the lines for the host log; never rejects. */
export async function setScales(vm: KernelHandle): Promise<string[]> {
	const lines: string[] = [];
	for (const name of ANIMATION_SCALES) {
		const got = await run(vm, "settings", ["get", "global", name]);
		if ("fail" in got) { lines.push(got.fail); continue; }
		if (!isDefaultScale(got.out)) { lines.push(`${name} is ${got.out.trim()}: kept`); continue; }
		const put = await run(vm, "settings", ["put", "global", name, SCALE_TO]);
		lines.push("fail" in put ? put.fail : `${name} set to ${SCALE_TO}`);
	}
	return lines;
}

/**
 * The six apps the wake started, closed: `am wait-for-broadcast-idle` first (within `idleMs`; missing or past the
 * limit, the line says which and the kills run anyway), then `am kill` for each of the five, then microG's
 * gms:persistent when it is cached (CLOSE_GMS_PERSISTENT). `installing` names the file whose install the page runs
 * (android-apk.ts installing()): then the six stay open for this wake. Resolves to the lines for the host log; never
 * rejects.
 */
export async function closeWakeApps(vm: KernelHandle, installing: () => string | undefined = () => undefined, idleMs = BROADCAST_IDLE_MS): Promise<string[]> {
	const lines: string[] = [];
	const idle = await run(vm, "am", ["wait-for-broadcast-idle"], idleMs);
	if ("fail" in idle) lines.push(`${idle.fail}: closing the wake's apps anyway`);
	const busy = installing();
	if (busy) return [...lines, `the wake's apps left open for this wake: ${busy} is installing`];
	const closed: string[] = [];
	for (const app of WAKE_APPS) {
		const k = await run(vm, "am", ["kill", app]);
		if ("fail" in k) lines.push(k.fail);
		else closed.push(app);
	}
	if (closed.length) lines.push(`the wake's apps closed: ${closed.join(", ")}`);
	const gms = await run(vm, "sh", ["-c", CLOSE_GMS_PERSISTENT], EXEC_MS, `closing ${GMS_PERSISTENT}`);
	const said = "fail" in gms ? gms.fail : gms.out.trim().split("\n").join("; ");
	if (said) lines.push(said);
	return lines;
}

/** A wake's tweaks (android.ts gives the real ones): the look service's start, the night mode, the scales, the kills. */
export interface WakeSteps {
	look: () => Promise<unknown>;
	night: () => Promise<unknown>;
	scales: () => Promise<unknown>;
	close: () => Promise<unknown>;
}

/**
 * Once per wake: the look service's start, then the night mode (so the page's switch wakes the new loop); the scales at
 * once (they wait for nothing); the kills once `screen` (the restored screen's check; at once after a boot) has ended,
 * whether it passed or not. Resolves once every step has ended; never rejects.
 */
export async function wakeTweaks(steps: WakeSteps, screen: Promise<unknown>): Promise<void> {
	const look = steps.look().then(() => steps.night(), () => steps.night());
	const scales = steps.scales();
	const close = screen.then(() => steps.close(), () => steps.close());
	await Promise.allSettled([look, scales, close]);
}

/**
 * What a Save, a Download and a Share wait for before the night chain (android.ts tweaks): the wake's tweaks. A
 * restore's wait begins before its wake (begin), so a Save pressed before the wake's callback waits too; it ends with the
 * tweaks the callback runs (run), or at the wake's own end without them (end), or after `capMs` at most, so a Save never
 * waits for good. `waiting` while it has not ended (the Save's status line says so).
 */
export class WakeWait {
	#done: Promise<void> = Promise.resolve();
	#open: ((then?: Promise<void>) => void) | null = null;
	#waiting = false;
	get done(): Promise<void> { return this.#done; }
	get waiting(): boolean { return this.#waiting; }

	/** A wake begins: what a Save waits for from now on ends at run's tweaks, at end(), or after `capMs`. */
	begin(capMs: number): void {
		this.#open?.();
		let resolve!: (then?: Promise<void>) => void;
		const done = (this.#done = new Promise<void>((r) => (resolve = r as (then?: Promise<void>) => void)));
		this.#waiting = true;
		const cap = setTimeout(() => this.#close(), capMs);
		this.#open = (then) => {
			clearTimeout(cap);
			resolve(then);
			if (!then) this.#waiting = false;
			else void then.then(() => { if (this.#done === done) this.#waiting = false; });
		};
	}

	/** The wake's tweaks run (wakeTweaks' promise, which never rejects): a Save waits for them. */
	run(tweaks: Promise<void>): void {
		if (this.#open) return this.#close(tweaks);
		const done = (this.#done = tweaks);
		this.#waiting = true;
		void done.then(() => { if (this.#done === done) this.#waiting = false; });
	}

	/** The wake ended: a Save stops waiting for it unless its tweaks run. */
	end(): void {
		this.#close();
	}

	#close(then?: Promise<void>): void {
		const open = this.#open;
		this.#open = null;
		open?.(then);
	}
}
