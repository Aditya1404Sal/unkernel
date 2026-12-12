// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the android page shows for its status lines (the `state` record of android.ts, window.android.state), without
// a DOM: the toast an event gives (toastFor); the Details text (statusLines). The rules read the values android.ts and
// android-apk.ts write, so a change of those texts changes these. And the running panel's state line (stateLine,
// uptimeText) and the stage's corner dot (stageDot), from the store's fields (android-ui.ts), and its internet from the
// Wisp client's lines (netOfLog).
import type { AndroidUi } from "./android-ui.ts";
import { COPY_PRIVATE, MB, SAVED_TITLE, fileRefused } from "./wasmdroid-text.ts";

/** What the status line `snapshot` says once a restore gave way to a fresh boot (android.ts fallBack). */
const FRESH_INSTEAD = "; booting LineageOS fresh instead";

/** The kernel's per-CPU memory failure (the status line `kernel`) for a visitor: its toast. */
const PERCPU_TEXT = "Android ran out of per-CPU memory, so some of its services did not start: reload the page";

/** How long the phone has run: "12m 04s" under an hour, "1h 02m" from an hour on (whole seconds, never negative). */
export function uptimeText(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const two = (n: number) => String(n).padStart(2, "0");
	return s < 3600 ? `${Math.floor(s / 60)}m ${two(s % 60)}s` : `${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m`;
}

/**
 * The running panel's state line at `now` (performance.now()): Ended (off) once the session ended; Running (ok) once
 * the phone is touchable (`runningSince`); else Starting (warn). Its facts, each only when known: the CPU count, the
 * screen size it runs at, internet on or off, and the uptime while it runs.
 */
export function stateLine(ui: Pick<AndroidUi, "cpus" | "ran" | "ended" | "net" | "runningSince">, now: number): { tone: "ok" | "warn" | "off"; name: "Running" | "Starting" | "Ended"; facts: string[] } {
	const facts: string[] = [];
	if (ui.cpus) facts.push(`${ui.cpus} CPUs`);
	if (ui.ran) facts.push(ui.ran);
	if (ui.net) facts.push(`internet ${ui.net}`);
	if (ui.ended) return { tone: "off", name: "Ended", facts };
	if (ui.runningSince === null) return { tone: "warn", name: "Starting", facts };
	facts.push(uptimeText(now - ui.runningSince));
	return { tone: "ok", name: "Running", facts };
}

/** The corner dot's words while the rest of Android comes in, and once none of it is left. */
const FILLING_TEXT = "Running. Getting the rest of Android in the background";
const READY_TEXT = "Running and fully ready: this phone needs nothing more from the network";

/**
 * The stage's corner dot (StageDot.tsx): Ended (off) once the session ended; Starting (warn) until the phone is
 * touchable, with the start bytes (the landing circle's while it downloads, else all of `downloadTotal`); then Running
 * (ok): a ring that fills (`fill`, 0 to 1) with the background pieces' bytes (one that stopped stays where it is) until
 * they are all in (`pieces.done`: ready); a phone that reads the image from the server (`pieces.network`) is never
 * ready, so its dot says Running only. `text` is its tooltip and its aria-label; `label`, where given, its aria-label
 * instead: a filling ring's share in steps of 10 %, so a screen reader is not told each MB.
 */
export function stageDot(ui: Pick<AndroidUi, "ended" | "runningSince" | "circle" | "downloadTotal" | "pieces">): { state: "starting" | "filling" | "running" | "ready" | "ended"; tone: "warn" | "ok" | "off"; fill: number | null; text: string; label?: string } {
	if (ui.ended) return { state: "ended", tone: "off", fill: null, text: "Ended" };
	if (ui.runningSince === null) {
		const c = ui.circle, all = ui.downloadTotal ?? 0;
		const [got, total] = c.kind === "downloading" ? [c.got, c.total] : [all, all];
		return { state: "starting", tone: "warn", fill: null, text: `Starting: getting Android${total > 0 ? ` (${MB(got)} of ${MB(total)} MB)` : ""}` };
	}
	const p = ui.pieces;
	if (p?.network) return { state: "running", tone: "ok", fill: null, text: "Running" };
	if (p?.done) return { state: "ready", tone: "ok", fill: null, text: READY_TEXT };
	if (!p || p.total <= 0) return { state: "filling", tone: "ok", fill: 0, text: FILLING_TEXT };
	const fill = Math.min(1, p.got / p.total);
	return { state: "filling", tone: "ok", fill, text: `${FILLING_TEXT}: ${MB(p.got)} of ${MB(p.total)} MB`, label: `${FILLING_TEXT}: ${Math.floor(fill * 10 + 1e-9) * 10}%` };
}

/**
 * The phone's internet after a console line of the Wisp client (js/core/net-wisp.ts): on once it connected, off when it
 * could not reach a server, unknown (null) once the connection closed, until it connects again; undefined: no change.
 */
export function netOfLog(line: string): AndroidUi["net"] | undefined {
	if (/\[net\] wisp connected/.test(line)) return "on";
	if (/\[net\] wisp servers? .* unavailable; guest network offline/.test(line)) return "off";
	if (/\[net\] wisp connection closed/.test(line)) return null;
	return undefined;
}

/** The message of an `apk` status line, `<file> (<size>): <m>` (android-apk.ts show()), else null. */
const apkMessage = (v: string) => /^.*? \([^()]*\): ([\s\S]*)$/.exec(v)?.[1] ?? null;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A status line's text without the page time it ends with ("(at 70.2 s)", "(60.1 s)"). */
const untimed = (v: string) => v.replace(/ \((?:at )?\d+(?:\.\d+)? s\)$/, "");
/** A status line's text for a visitor: untimed, from a capital. */
const plain = (v: string) => capital(untimed(v));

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
 * end (Save my phone's: SAVED_TITLE) and its refusal (not its ready and waits lines: the Save button and its note say those), and Sync disk's
 * result. The kernel's per-CPU memory failure. A saved phone's download (COPY_PRIVATE; not the line of the copy made
 * for it, which the download's follows) or why there is none, and a file that was not loaded (fileRefused; a load's
 * other lines give none). The end of an install and of a Save, a Save's refusal, a download, a refused file and the
 * per-CPU memory failure stay. The texts are the lines' without their page time, from a capital.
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
			if (m.startsWith("failed after")) {
				const why = m.slice(m.indexOf(": ") + 2);
				// "installed X, but ...": the app is in, so the toast does not say it did not install.
				return { msg: why.startsWith("installed ") ? capital(why) : `The APK did not install: ${why}`, stay: true };
			}
			if (m.startsWith("Android is not ready") || m.startsWith("no Android runs")) return { msg: capital(m) };
			return null;
		}
		case "apk room":
			return { msg: plain(value), stay: true };
		case "apk refused":
		case "cpus refused":
			return { msg: plain(value) };
		case "files room":
		case "files index":
			return { msg: plain(value), stay: true };
		case "files":
			// Progress and the end of a send give none: the portal and the HUD say them. Failures stay; a refusal shows.
			if (value.startsWith("failed: ")) return { msg: value.slice("failed: ".length), stay: true };
			if (value.startsWith("not saved: ")) return { msg: plain(value.slice("not saved: ".length)), stay: true };
			if (value.startsWith("refused: ")) return { msg: plain(value.slice("refused: ".length)) };
			return null;
		case "snapshot":
			return value.startsWith("not restored") && value.includes(FRESH_INSTEAD) ? { msg: "The saved phone did not restore; Android starts fresh" } : null;
		case "save":
			if (value.startsWith("saved in this browser")) return { msg: SAVED_TITLE, stay: true };
			if (value.startsWith("saved in")) return { msg: "Saved: the three files are in your downloads", stay: true };
			if (value.startsWith("refused: ")) return { msg: plain(value.slice("refused: ".length)), stay: true };
			if (value.startsWith("ready: ") || value.startsWith("waits: ") || value.startsWith("a copy made in ")) return null;
			return { msg: `Saving: ${plain(value).replace(/^./, (c) => c.toLowerCase())}`, progress: true };
		case "sync":
			return { msg: value.startsWith("flushed") ? "Disk synced" : "The disk did not sync within 10 s" };
		case "download":
			if (value.startsWith("downloading ")) return { msg: COPY_PRIVATE, stay: true };
			return value.startsWith("not downloaded: ") ? { msg: plain(value.slice("not downloaded: ".length)), stay: true } : null;
		case "load":
			return value.startsWith("refused: ") ? { msg: fileRefused(untimed(value.slice("refused: ".length))), stay: true } : null;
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
