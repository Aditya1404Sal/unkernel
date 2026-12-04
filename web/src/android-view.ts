// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the android page shows for its status lines (the `state` record of android.ts, window.android.state), without
// a DOM: the top bar's boot ring and its text while Android starts, else a state pill (stageView, pillView); the
// toast an event gives (toastFor); the Details text (statusLines). The rules read the values android.ts and
// android-apk.ts write, so a change of those texts changes these.

/** Where the machine is, from the status lines. */
type Phase = "Not started" | "Stopped" | "Running" | "Restoring" | "Starting";

/** What the status line `snapshot` says once a restore gave way to a fresh boot (android.ts fallBack). */
const FRESH_INSTEAD = "; booting LineageOS fresh instead";

/**
 * The phase of `state`, the first rule that matches: the stage android.ts writes says the page could not start
 * (cannotRun's "not started") or failed (main's "failed"); the kernel panicked or the machine exited; it runs, once a
 * boot's home screen shows (the status line `home screen`) and at once once a restore runs (its snapshot is at the
 * home screen, and no new home screen line comes); a restore runs while its stage says so, and through its other
 * stages (the manifest's fetch, the SDK's start-up, a second try) while the status line `snapshot` is set and does not
 * say that a fresh boot takes its place; anything else (no stage yet, a boot, the SDK's progress) is starting.
 */
function phaseOf(state: Record<string, string>): Phase {
	const stage = state.stage ?? "";
	if (/^(not started|failed)/.test(stage)) return "Not started";
	if (stage.startsWith("exited") || stage.startsWith("kernel panic")) return "Stopped";
	if (state["home screen"] !== undefined || stage.startsWith("restored")) return "Running";
	if (stage.startsWith("restor")) return "Restoring";
	if (state.snapshot !== undefined && !state.snapshot.includes(FRESH_INSTEAD)) return "Restoring";
	return "Starting";
}

/** The kernel failed: its panic (the stage android.ts writes at the console's line), or an exit of a panic, a trap or a fatal error (codes 253 to 255). */
const crashed = (state: Record<string, string>) => /^kernel panic|^exited: .*\(code 25[345]\)$/.test(state.stage ?? "");

/**
 * The top bar's state: busy while Android starts or a restore runs, with the seconds since the page loaded (`nowS`,
 * as android.ts's secs(); shown whole), and the ring turning (p -1: no progress to show); else the phase (p 1).
 * `phase` is the text's word alone, for a screen reader (the seconds change every second).
 */
export function stageView(state: Record<string, string>, nowS: number): { busy: boolean; phase: Phase; text: string; p: number } {
	const phase = phaseOf(state);
	if (phase === "Starting" || phase === "Restoring") return { busy: true, phase, text: `${phase} · ${Math.max(0, Math.floor(nowS))} s`, p: -1 };
	return { busy: false, phase, text: phase, p: 1 };
}

/** The top bar's pill once a Save ended the session (android-ui.ts uiEnded). */
export const ENDED_TEXT = "This session ended with its Save; reload to start again";

/** The kernel's per-CPU memory failure (the status line `kernel`) for a visitor: its toast, and the pill's title. */
const PERCPU_TEXT = "Android ran out of per-CPU memory, so some of its services did not start: reload the page";

/**
 * The pill the top bar shows once Android is no longer starting: Running with the CPU count (`cpus`, the session's;
 * undefined: not known), a warning when the kernel ran out of per-CPU memory (the status line `kernel`; `title` says
 * what to do), Not started as an error, Stopped as off, or as an error once the kernel failed (`title`: so); a session
 * a Save ended (`ended`) says so, off. While Android starts it names the phase, off.
 */
export function pillView(state: Record<string, string>, cpus: number | undefined, ended = false): { tone: "ok" | "warn" | "err" | "off"; text: string; title?: string } {
	if (ended) return { tone: "off", text: ENDED_TEXT };
	const phase = phaseOf(state);
	if (phase === "Not started") return { tone: "err", text: phase };
	if (phase === "Stopped") return crashed(state) ? { tone: "err", text: phase, title: "Android stopped: its kernel failed (Details has its log); reload the page" } : { tone: "off", text: phase };
	const text = phase === "Running" && cpus ? `Running · ${cpus} CPUs` : phase;
	if (state.kernel !== undefined) return { tone: "warn", text, title: PERCPU_TEXT };
	return { tone: phase === "Running" ? "ok" : "off", text };
}

/** The message of an `apk` status line, `<file> (<size>): <m>` (android-apk.ts show()), else null. */
const apkMessage = (v: string) => /^.*? \([^()]*\): ([\s\S]*)$/.exec(v)?.[1] ?? null;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A status line's text for a visitor: without the page time it ends with ("(at 70.2 s)", "(60.1 s)"), from a capital. */
const plain = (v: string) => capital(v.replace(/ \((?:at )?\d+(?:\.\d+)? s\)$/, ""));

/**
 * A toast: it goes after a while, or it stays (`stay`: an end or a refusal the visitor should read, until a press on
 * the phone, a while longer or the next toast), or it is a stage of a long action (`progress`: until the next toast,
 * which is the next stage or the action's end).
 */
export type ToastSpec = { msg: string; stay?: true; progress?: true };

/**
 * The toast for a status line `key` that changed to `value` (null: removed), or null for none. An APK install's end
 * (opened, installed with no app icon, failed) and a file that came before Android was ready, or on a visit where
 * none runs; its other stages give none (the Install APK button's label says it runs). A refusal (`apk refused`, `cpus
 * refused`) is its line. A restore that fell back to a fresh boot (not its second try). Save's stages (progress), its
 * end and its refusal (not its ready and waits lines: the Save button and its note say those), and Sync disk's
 * result. The kernel's per-CPU memory failure. The end of an install and of a Save, a Save's refusal and the per-CPU
 * memory failure stay. The texts are the lines' without their page time, from a capital.
 */
export function toastFor(key: string, value: string | null): ToastSpec | null {
	if (value === null) return null;
	switch (key) {
		case "apk": {
			const m = apkMessage(value);
			if (m === null) return null;
			const opened = /^opened (\S+) /.exec(m);
			if (opened) return { msg: `Installed and opened: ${opened[1]}`, stay: true };
			const installed = /^installed (\S+) in /.exec(m);
			if (installed && m.includes("no app icon")) return { msg: `Installed ${installed[1]}; it has no app icon to open`, stay: true };
			if (m.startsWith("failed after")) return { msg: `The APK did not install: ${m.slice(m.indexOf(": ") + 2)}`, stay: true };
			if (m.startsWith("Android is not ready") || m.startsWith("no Android runs")) return { msg: capital(m) };
			return null;
		}
		case "apk refused":
		case "cpus refused":
			return { msg: plain(value) };
		case "snapshot":
			return value.startsWith("not restored") && value.includes(FRESH_INSTEAD) ? { msg: "The saved phone did not restore; Android starts fresh" } : null;
		case "save":
			if (value.startsWith("saved in")) return { msg: "Saved: the three files are in your downloads", stay: true };
			if (value.startsWith("refused: ")) return { msg: plain(value.slice("refused: ".length)), stay: true };
			if (value.startsWith("ready: ") || value.startsWith("waits: ")) return null;
			return { msg: `Saving: ${plain(value).replace(/^./, (c) => c.toLowerCase())}`, progress: true };
		case "sync":
			return { msg: value.startsWith("flushed") ? "Disk synced" : "The disk did not sync within 10 s" };
		case "kernel":
			return { msg: PERCPU_TEXT, stay: true };
		default:
			return null;
	}
}

/** The status lines as `key: value` lines, in the order written (#status's text, and the Details sheet's). */
export function statusLines(state: Record<string, string>): string {
	return Object.entries(state).map(([k, v]) => `${k}: ${v}`).join("\n");
}
