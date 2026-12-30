// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's log reading without a DOM or a machine: its guest scripts (run as root with `sh -c`) and pure parsers
// of their threadtime output: crash rows, "not responding" rows, live log lines and Download full log's file.
import type { AppRef, CrashKind, CrashRow, LogLine } from "./android-ui.ts";
import { CRASH_KINDS, NO_CRASHES } from "./wasmdroid-text.ts";

/** The crash buffer's entries after the reader's start (a waiting reader). */
export const CRASH_SH = `exec logcat -b crash -v threadtime -T "$(date '+%s').000"`;
/** The events buffer's am_anr entries after the reader's start. */
export const ANR_SH = `exec logcat -b events -v threadtime -T "$(date '+%s').000" -s am_anr`;
/** After an am_anr line: the newest /data/anr file's name and size, then its "main" thread; exit 3 when /data/anr is empty. */
export const ANR_TRACE_SH = `f=$(ls -t /data/anr 2>/dev/null | head -n 1); [ -n "$f" ] || exit 3; echo "file $f $(stat -c %s "/data/anr/$f")"; sed -n '/^"main"/,/^$/p' "/data/anr/$f" | head -n 60`;
/** The app installed or updated last by any route (the newest /data/app/~~X/): `pkg uid`; exit 3 when /data/app holds none. */
export const LAST_APP_SH = 'o=$(ls -dt /data/app/~~*/ 2>/dev/null | head -n 1); [ -n "$o" ] || exit 3; for d in "$o"*/; do p=${d%/}; p=${p##*/}; p=${p%%-*}; echo "$p $(stat -c %u /data/data/$p 2>/dev/null)"; done';
/** The launcher apps, one `pkg uid` line each, sorted. */
export const APPS_SH = 'cmd package query-activities --brief --components -a android.intent.action.MAIN -c android.intent.category.LAUNCHER | while IFS=/ read -r p a; do case "$p" in *.*) echo "$p $(stat -c %u /data/data/$p 2>/dev/null)";; esac; done | sort -u';
/** An app's lines by its uid (a restart keeps the stream); `dump`: those still in the buffers. No count: it applies before the uid filter. */
export function logSh(uid: number, dump = false): string {
	if (!Number.isInteger(uid) || uid <= 0) throw new RangeError(`no app uid: ${uid}`);
	return `exec logcat ${dump ? "-d " : ""}-v threadtime --uid=${uid}`;
}

/** The live log's lines kept, and the most it shows; the most characters a line keeps; the most of a crash row's text. */
export const LOG_LINES_MAX = 5000, LOG_VIEW_MAX = 1000, LINE_CHARS = 2000, CRASH_TEXT_MAX = 65536;
/** The ANR reader runs with the phone: waiting, it forks nothing and uses no CPU (else it would run only with the panel open). */
export const ANR_ALWAYS = true;
/** A crash with no line for this long is whole (the crash buffer marks no end); libc's line waits this long for its tombstone. */
export const GAP_MS = 1500, NATIVE_WAIT_MS = 10_000;

/** `t` cut to `max` UTF-16 units, never between the two halves of a surrogate pair. */
function cut(t: string, max: number): string {
	if (t.length <= max) return t;
	const c = t.charCodeAt(max - 1);
	return t.slice(0, c >= 0xd800 && c <= 0xdbff ? max - 1 : max);
}

/** Lines from a stream's chunks: a line cut across chunks is held; a line keeps LINE_CHARS, the rest up to its end is dropped. */
export class LineSplitter {
	#part = "";
	#over = false;

	push(chunk: string): string[] {
		const out: string[] = [];
		let at = 0;
		for (let nl = chunk.indexOf("\n"); nl >= 0; nl = chunk.indexOf("\n", at)) {
			out.push(this.#take(chunk.slice(at, nl)));
			this.#part = "";
			this.#over = false;
			at = nl + 1;
		}
		if (at < chunk.length) this.#take(chunk.slice(at));
		return out;
	}

	/** The last line, if it had no newline. */
	end(): string[] {
		const last = this.#part;
		this.#part = "";
		this.#over = false;
		return last ? [last] : [];
	}

	#take(piece: string): string {
		if (!this.#over) {
			this.#part = cut(this.#part + piece, LINE_CHARS);
			this.#over = this.#part.length >= LINE_CHARS;
		}
		return this.#part.replace(/\r$/, "");
	}
}

/** A threadtime line's fields: `MM-DD HH:MM:SS.mmm PID TID LEVEL TAG: MESSAGE` (pids padded to 5: split on whitespace). */
interface Entry { time: string; pid: number; level: string; tag: string; msg: string }
const THREADTIME = /^\d\d-\d\d\s+(\d\d:\d\d:\d\d\.\d+)\s+(\d+)\s+\d+\s+([A-Z])\s(.*)$/;
function entryOf(line: string): Entry | null {
	if (line.startsWith("---------")) return null;
	const m = THREADTIME.exec(line);
	if (!m) return null;
	const rest = m[4]!;
	const at = rest.indexOf(": ");
	const [tag, msg] = at >= 0 ? [rest.slice(0, at), rest.slice(at + 2)] : rest.endsWith(":") ? [rest.slice(0, -1), ""] : [null, ""];
	if (tag === null) return null;
	return { time: m[1]!, pid: Number(m[2]), level: m[3]!, tag: tag.trim(), msg };
}

/** Row ids, increasing for the page's life. */
let rowIds = 0;
/** Line ids of the live log, increasing for the page's life. */
let logIds = 0;
/** The app of a process: `pkg:name` (an app's other process) is the app; another name stays as it is. */
const appOf = (proc: string) => /^([A-Za-z][\w.]*):[\w.]+$/.exec(proc)?.[1] ?? proc;
const textOf = (lines: readonly string[]) => cut(lines.join("\n"), CRASH_TEXT_MAX);
const row = (kind: CrashKind, at: number, proc: string, pid: number, head: string, lines: readonly string[], note: string): CrashRow =>
	({ id: ++rowIds, at, pkg: appOf(proc), label: null, kind, head, text: textOf(lines), pid, note });

/** A Java crash being read: its pid's AndroidRuntime lines from FATAL EXCEPTION on. */
interface Java { pid: number; at: number; last: number; thread: string; proc: string | null; lines: string[] }
/** libc's Fatal signal line: the crashed pid, its name (the kernel's, at most 15 characters), the signal. */
interface Signal { pid: number; name: string; sig: string; head: string; line: string; at: number }
/** A tombstone being read: crash_dump's lines (`dump`, its pid), and from them the crashed pid, its process, its signal line, its frames. */
interface Tomb { dump: number; at: number; last: number; lines: string[]; pid: number | null; proc: string | null; head: string | null; frames: number | null; seen: number }

const FATAL = /^(\*\*\* )?FATAL EXCEPTION(?: IN SYSTEM PROCESS)?: (.*)$/;
const PROCESS = /^Process: (.+?), PID: (\d+)/;
const FATAL_SIGNAL = /^(Fatal signal (\d+) \((\w+)\)(?:, code -?\d+ \([^)]*\))?).*? pid (\d+) \((.*)\)$/;
const PID_LINE = /^pid: (\d+), (?:ppid: \d+, )?tid: \d+, name: .*?>>> (.+) <<<$/;

/** CRASH_SH's rows from chunks of any size: Java crashes (whole after GAP_MS) and native ones (libc's line + tombstone); push("") polls. */
export function crashFeed(now: () => number): { push(chunk: string): CrashRow[]; end(): CrashRow[]; readonly pending: boolean } {
	const lines = new LineSplitter();
	const javas = new Map<number, Java>(), tombs = new Map<number, Tomb>();
	let signals: Signal[] = [];

	const javaRow = (j: Java): CrashRow => {
		const head = j.lines.slice(1).find((l) => l.trim() && !PROCESS.test(l) && !l.trim().startsWith("at ")) ?? j.lines[0]!;
		return row("crash", j.at, j.proc ?? `pid ${j.pid}`, j.pid, head, j.lines, `pid ${j.pid} · thread ${j.thread}`);
	};
	const signalRow = (s: Signal, tomb?: Tomb): CrashRow => {
		const lines = tomb ? [s.line, ...tomb.lines] : [s.line];
		return row("native", s.at, tomb?.proc ?? s.name, tomb?.pid ?? s.pid, tomb?.head ?? s.head, lines, `pid ${tomb?.pid ?? s.pid} · ${s.sig}`);
	};
	const tombRow = (t: Tomb): CrashRow => {
		let i = signals.findIndex((s) => s.pid === t.pid);
		if (i < 0 && t.proc) i = signals.findIndex((s) => t.proc!.endsWith(s.name));
		if (i >= 0) {
			const [s] = signals.splice(i, 1);
			return signalRow(s!, t);
		}
		const sig = /^signal \d+ \((\w+)\)/.exec(t.head ?? "")?.[1];
		const pid = t.pid ?? t.dump;
		return row("native", t.at, t.proc ?? `pid ${pid}`, pid, t.head ?? t.lines[0]!, t.lines, sig ? `pid ${pid} · ${sig}` : `pid ${pid}`);
	};

	function take(line: string, out: CrashRow[]) {
		const e = entryOf(line);
		if (!e) return;
		const t = now();
		if (e.tag === "AndroidRuntime") {
			const f = FATAL.exec(e.msg);
			if (f) {
				const old = javas.get(e.pid);
				if (old) out.push(javaRow(old));
				javas.set(e.pid, { pid: e.pid, at: t, last: t, thread: f[2]!, proc: f[1] ? "system_server" : null, lines: [e.msg] });
				return;
			}
			const j = javas.get(e.pid);
			if (!j) return;
			j.lines.push(e.msg);
			j.last = t;
			j.proc ??= PROCESS.exec(e.msg)?.[1] ?? null;
		} else if (e.tag === "libc") {
			const m = FATAL_SIGNAL.exec(e.msg);
			if (m) signals.push({ pid: Number(m[4]), name: m[5]!, sig: m[3]!, head: m[1]!, line: e.msg, at: t });
		} else if (e.tag === "DEBUG") {
			if (e.msg.startsWith("*** ***")) {
				const old = tombs.get(e.pid);
				if (old) out.push(tombRow(old));
				tombs.set(e.pid, { dump: e.pid, at: t, last: t, lines: [e.msg], pid: null, proc: null, head: null, frames: null, seen: 0 });
				return;
			}
			const tb = tombs.get(e.pid);
			if (!tb) return;
			tb.lines.push(e.msg);
			tb.last = t;
			const p = PID_LINE.exec(e.msg);
			if (p) [tb.pid, tb.proc] = [Number(p[1]), p[2]!];
			else if (tb.head === null && /^signal \d+ \(\w+\)/.test(e.msg)) tb.head = e.msg;
			else if (/^\d+ total frames$/.test(e.msg)) tb.frames = Number(e.msg.split(" ")[0]);
			else if (/^\s+#\d+ pc /.test(e.msg)) tb.seen++;
			if (tb.frames !== null && tb.seen >= tb.frames) {
				tombs.delete(e.pid);
				out.push(tombRow(tb));
			}
		}
	}

	/** The crashes that became whole by now (all of them at the end). */
	function due(out: CrashRow[], all: boolean) {
		const t = now();
		for (const [pid, j] of javas) if (all || t - j.last >= GAP_MS) {
			javas.delete(pid);
			out.push(javaRow(j));
		}
		for (const [pid, tb] of tombs) if (all || t - tb.last >= GAP_MS) {
			tombs.delete(pid);
			out.push(tombRow(tb));
		}
		const late = signals.filter((s) => all || t - s.at >= NATIVE_WAIT_MS);
		signals = signals.filter((s) => !late.includes(s));
		for (const s of late) out.push(signalRow(s));
	}

	return {
		push(chunk) {
			const out: CrashRow[] = [];
			for (const l of lines.push(chunk)) take(l, out);
			due(out, false);
			return out;
		},
		end() {
			const out: CrashRow[] = [];
			for (const l of lines.end()) take(l, out);
			due(out, true);
			return out;
		},
		get pending() {
			return javas.size > 0 || tombs.size > 0 || signals.length > 0;
		},
	};
}

/** A native frame's line in a crash's text. */
export const NATIVE_FRAME = /^#\d+ pc /;
/** A line of a crash's text is `pkg`'s own: a Java frame in its package, or a native frame in its installed code (/data/app/…/pkg-…/). */
export function ownLine(line: string, pkg: string): boolean {
	const t = line.trim();
	if (t.startsWith("at ")) return t.startsWith(`at ${pkg}.`);
	return NATIVE_FRAME.test(t) && t.includes(`/${pkg}-`);
}

const AM_ANR = /^\[(\d+),(\d+),([^,]+),([^,]*),(.*)\]$/;
/** A "not responding" row from an am_anr line and ANR_TRACE_SH's answer; the trace joins only if its main thread is the pid's. */
export function anrRow(eventLine: string, trace: string | null, now: number): CrashRow | null {
	const e = entryOf(eventLine);
	if (!e || e.tag !== "am_anr") return null;
	const m = AM_ANR.exec(e.msg);
	if (!m) return null;
	const pid = Number(m[2]), proc = m[3]!, reason = m[5]!;
	const lines = [`ANR in ${proc}`, `PID: ${pid}`, `Reason: ${reason}`];
	const main = (trace ?? "").split("\n").filter((l, i) => !(i === 0 && l.startsWith("file ")));
	while (main.length && !main.at(-1)!.trim()) main.pop();
	const tid = /\bsysTid=(\d+)/.exec(main.join("\n"))?.[1];
	if (main.length && main[0]!.startsWith('"main"') && (tid === undefined || Number(tid) === pid)) lines.push("", ...main);
	return row("anr", now, proc, pid, reason, lines, `pid ${pid}`);
}

/** A live log line (threadtime; the `---------` lines and others: null); a line over LINE_CHARS is cut. */
export function parseLogLine(line: string): LogLine | null {
	const e = entryOf(cut(line, LINE_CHARS));
	return e && { id: ++logIds, time: e.time, level: e.level, tag: e.tag, msg: e.msg };
}

/** The newest raw line a live log took, and how many times in a row it came: what a restarted reader replays up to. */
export interface LogMark { line: string; dup: number }
/** The mark once `line` (a raw threadtime line) was taken. */
export const markAfter = (m: LogMark | null, line: string): LogMark => (m?.line === line ? { line, dup: m.dup + 1 } : { line, dup: 1 });

/** A threadtime line's `MM-DD HH:MM:SS.mmm`, else null. */
const stampOf = (line: string) => /^\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+/.exec(line)?.[0] ?? null;
/** Stamp `a` is after `b`; months more than 6 apart are a year's turn. */
function later(a: string, b: string): boolean {
	const ma = Number(a.slice(0, 2)), mb = Number(b.slice(0, 2));
	return Math.abs(ma - mb) > 6 ? ma < mb : a > b;
}

/** A pause this long (ms) in a restarted reader's output ends its replay burst, and with it the skip. */
export const REPLAY_GAP_MS = 500;
/** The skip ends this long (ms) after a restarted reader's first output, pause or none (a chatty app never pauses). */
export const REPLAY_CAP_MS = 3000;

/** A restarted reader's filter (true: keep): its replay goes up to the mark's line (all its copies), else up to the
 * first line stamped after it; the reader drops the filter at a pause of REPLAY_GAP_MS or after REPLAY_CAP_MS. */
export function replayFilter(m: LogMark): (line: string) => boolean {
	const at = stampOf(m.line);
	let skipping = true, seen = 0;
	return (line) => {
		if (!skipping) return true;
		if (line === m.line) {
			if (++seen >= m.dup) skipping = false;
			return false;
		}
		seen = 0;
		const t = stampOf(line);
		if (t && at && later(t, at)) skipping = false;
		return !skipping;
	};
}

/** The filter as plain text, case ignored, in the line's tag and message; an empty filter takes every line. */
export function lineMatches(l: LogLine, filter: string): boolean {
	const q = filter.trim().toLowerCase();
	return !q || `${l.tag} ${l.msg}`.toLowerCase().includes(q);
}

/** What the live log shows: the newest LOG_VIEW_MAX lines that match the filter, oldest first. */
export function logView(lines: readonly LogLine[], filter: string): LogLine[] {
	const out: LogLine[] = [];
	for (let i = lines.length - 1; i >= 0 && out.length < LOG_VIEW_MAX; i--) if (lineMatches(lines[i]!, filter)) out.push(lines[i]!);
	return out.reverse();
}

/** LAST_APP_SH's and APPS_SH's `pkg uid` lines as apps; a package with no data folder yet has uid -1 (not known). */
export function parseAppLines(text: string): AppRef[] {
	const apps: AppRef[] = [];
	for (const l of text.split("\n")) {
		const m = /^([A-Za-z][\w.]*) (\d*)\s*$/.exec(l);
		if (m) apps.push({ pkg: m[1]!, uid: m[2] ? Number(m[2]) : -1, label: null });
	}
	return apps;
}

const two = (n: number) => String(n).padStart(2, "0");
/** A time on this computer's clock: 2026-12-18 12:04:05. */
const stamp = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

/** Download full log's text: the crash rows as the Crashes tab orders them, then the app's recent log (null: not read). */
export function fullLogText(o: { rows: readonly CrashRow[]; app: AppRef | null; appLog: string | null; made: Date }): string {
	const newest = (a: CrashRow, b: CrashRow) => b.at - a.at || b.id - a.id;
	const rows = [...o.rows].sort(newest);
	const sorted = [...rows.filter((r) => r.pkg === o.app?.pkg), ...rows.filter((r) => r.pkg !== o.app?.pkg)];
	const out = [`wasmdroid log of ${o.app?.pkg ?? "this phone"}, made ${stamp(o.made)} on this computer's clock`, ""];
	out.push(`Crashes: ${sorted.length}${o.app ? `, ${o.app.pkg}'s first` : ""}, newest first`, "");
	if (!sorted.length) out.push(NO_CRASHES, "");
	for (const r of sorted) out.push(`${stamp(new Date(r.at))}  ${CRASH_KINDS[r.kind]}  ${r.pkg}${r.note ? `  ${r.note}` : ""}`, r.text, "");
	if (o.app) {
		if (o.appLog === null) out.push(`The recent log of ${o.app.pkg} could not be read.`);
		else out.push(`The recent log of ${o.app.pkg}:`, o.appLog.replace(/\n+$/, "") || "No lines.");
	} else out.push("No app under test, so no app log.");
	return `${out.join("\n")}\n`;
}

/** Download full log's file name: wasmdroid-log-<package, or phone>-YYYYMMDD-HHMMSS.txt (this computer's clock). */
export const fullLogName = (app: AppRef | null, made: Date): string =>
	`wasmdroid-log-${app ? app.pkg.replace(/[^\w.-]/g, "_") : "phone"}-${made.getFullYear()}${two(made.getMonth() + 1)}${two(made.getDate())}-${two(made.getHours())}${two(made.getMinutes())}${two(made.getSeconds())}.txt`;
