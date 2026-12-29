// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's session: hidden root readers (vm.spawn) whose output becomes the phone's crash rows and live log in
// the store; none runs across a snapshot, and log text never reaches runs.
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult, PtyEnd, Subprocess } from "../../js/core/tty.ts";
import {
	ANR_ALWAYS, ANR_SH, ANR_TRACE_SH, APPS_SH, CRASH_SH, LAST_APP_SH, LOG_LINES_MAX, LineSplitter, anrRow, crashFeed, fullLogName, fullLogText, logSh, markAfter,
	parseAppLines, parseLogLine, REPLAY_CAP_MS, REPLAY_GAP_MS, replayFilter, type LogMark,
} from "./android-logcat.ts";
import { END_MS, END_SH, SH } from "./android-term.ts";
import { androidUi, debugReading, phoneDebugOf, uiCrashes, uiPhoneDebug, type AppRef, type CrashKind, type CrashRow, type LogLine } from "./android-ui.ts";

export type DebugReader = "crash" | "anr" | "log";
/** A reader as window.android records it: when it started and ended, why it ended, its rows by kind or its lines. Never log text. */
export interface DebugRun { reader: DebugReader; at: number; ended?: number; why?: string; rows: Partial<Record<CrashKind, number>>; lines?: number }

/** The Debug panel's session, as the page and its components call it. */
export interface DebugApi {
	/** The phone (`phone`: its number) serves exec on `vm`: the crash reader starts with it. */
	ready(vm: KernelHandle, phone: number): void;
	/** An APK drop or pick installed `pkg`: the app under test. */
	installed(pkg: string): void;
	/** The live log follows `pkg` (one of the phone's apps). */
	pickApp(pkg: string): void;
	pause(on: boolean): void;
	clear(): void;
	filter(text: string): void;
	/** The app under test's recent log (one logSh(uid, true)); null: there is no such app, or it could not be read. */
	recentLog(): Promise<string | null>;
	/** `pkg`'s (else the app under test's) recent log lines, oldest first; null: no such app, or the phone cannot be read now. Rejects when the read fails. */
	appLog(pkg: string | undefined, signal: AbortSignal): Promise<string[] | null>;
	/** The crash rows the store holds, oldest first. */
	crashRows(): readonly CrashRow[];
	/** Download full log: the crash rows and the app's recent log as one .txt. */
	download(): Promise<void>;
	/** Every reader's process killed, within END_MS; none starts until afterSnapshot. */
	beforeSnapshot(): Promise<void>;
	/** After a beforeSnapshot: the readers the phone and the open panel need start again (else nothing). */
	afterSnapshot(): void;
	/** The machine ended: so did its readers (no guest command). */
	machineEnded(): void;
	readonly runs: readonly DebugRun[];
}

/** The rows' clock (ms since the epoch), END_MS, where Download full log's file goes, when the live log's next store write runs, am_anr's wait for its trace. */
export interface DebugOptions {
	now?: () => number;
	endMs?: number;
	save?: (blob: Blob, name: string) => void;
	frame?: (f: () => void) => void;
	traceMs?: number;
}

/** A crash still open is looked at again this often; am_anr's /data/anr file is read this long after it (written ~150 ms later). */
const CHECK_MS = 500, TRACE_MS = 1500;
/** A read's budget (LAST_APP_SH, APPS_SH, a trace), and the dump's, with the most it may print. */
const READ_MS = 10_000, DUMP_MS = 30_000, DUMP_MAX = 16 << 20;

/** The live log's lines go to the store at most this often (about 8 times a second). */
export const LOG_FLUSH_MS = 120;

const DONE = Promise.resolve();
/** The most reader sessions kept for the next snapshot's sweep (the oldest go). */
const UNSWEPT_MAX = 8;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** `a` has a uid the log can follow (an app's, never root's). */
const knownUid = (a: AppRef | null | undefined): a is AppRef => !!a && Number.isInteger(a.uid) && a.uid > 0;
const pageMs = () => Math.round(performance.now());
const whyOf = (e: PtyEnd) => (e.type === "exit" ? `exit ${e.code}` : e.type === "signal" ? `signal ${e.signal}` : e.type === "closed" ? "closed" : "lost");

/** `p`, or nothing once `ms` passed; never rejects. */
function within(p: Promise<unknown>, ms: number): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, ms);
		p.then(() => {}, () => {}).finally(() => {
			clearTimeout(timer);
			resolve();
		});
	});
}

/** A file to the person's downloads. */
function saveFile(blob: Blob, name: string) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** One reader, from its spawn to its end (`over`: the page ended it, `closing` then too, or it ended on its own). */
interface Reader { kind: DebugReader; vm: KernelHandle; run: DebugRun; abort: AbortController; over: boolean; closing: boolean; opened: Promise<void>; proc?: Subprocess; uid?: number }
/** What a reader does with its output, decoded; and at its end. */
interface Taker { push(text: string): void; end(): void }

export function debugSession(o: DebugOptions = {}): DebugApi {
	const now = o.now ?? Date.now;
	const endMs = o.endMs ?? END_MS;
	const frame = o.frame ?? ((f: () => void) => void setTimeout(f, LOG_FLUSH_MS));
	const traceMs = o.traceMs ?? TRACE_MS;
	const save = o.save ?? saveFile;
	const runs: DebugRun[] = [];
	let vm: KernelHandle | null = null, phone = 0;
	/** From beforeSnapshot to afterSnapshot: no reader or read starts. */
	let held = false;
	const readers: Partial<Record<DebugReader, Reader>> = {};
	/** Readers that ended on their own: not started again until afterSnapshot or the panel's open. */
	const quit = new Set<DebugReader>();
	/** The reads under way (LAST_APP_SH, APPS_SH, a trace, the dump): aborted at a snapshot and at the machine's end. */
	let reads = new AbortController();
	/** The person picked the live log's app; else it follows the app under test. */
	let picked = false;
	/** Bumped by installed(): a LAST_APP_SH answer that started before it is stale. */
	let gen = 0;
	/** Debug, Logcat or Crashes shows (debugReading): the log reader and the app reads run then. */
	let open = debugReading(androidUi.get());
	/** Live log lines not yet in the store, and those that came while paused. */
	let pending: LogLine[] = [], paused: LogLine[] = [], queued = false;
	/** The newest line the live log took of `uid`: a restarted reader drops its replay up to it (kept through Clear). */
	let mark: (LogMark & { uid: number }) | null = null;
	/** The last machine ready() saw: the mark resets only for another (a refused save's machineEnded keeps it). */
	let seen: KernelHandle | null = null;
	let appRead: Promise<void> | null = null, appAgain = false, appsRead: Promise<void> | null = null;
	/** Stops and reads still settling, which a snapshot waits for too; and reader sessions (pid: machine) END_SH has not ended. */
	const settling = new Set<Promise<unknown>>();
	const unswept = new Map<number, KernelHandle>();

	const d = () => phoneDebugOf(androidUi.get(), phone);
	const all = () => Object.values(readers);
	function track<T>(p: Promise<T>): Promise<T> {
		settling.add(p);
		const off = () => void settling.delete(p);
		p.then(off, off);
		return p;
	}

	async function read(v: KernelHandle, sh: string, ms = READ_MS, maxBuffer?: number, extra?: AbortSignal): Promise<ExecResult | null> {
		try {
			const signal = AbortSignal.any([reads.signal, AbortSignal.timeout(ms), ...(extra ? [extra] : [])]);
			return await track(v.exec(SH, ["-c", sh], { user: 0, signal, ...(maxBuffer ? { maxBuffer } : {}) }));
		} catch {
			return null;
		}
	}

	/** The app under test's recent log (one logSh(uid, true) read); null: no such app, or the read failed. */
	async function recentLog(): Promise<string | null> {
		if (!knownUid(d().app)) await readApp();
		const app = d().app, v = vm;
		if (!v || held || !knownUid(app)) return null;
		const x = await read(v, logSh(app.uid, true), DUMP_MS, DUMP_MAX);
		return x?.exitCode === 0 ? x.stdout : null;
	}

	/** The log lines of `pkg` (else the app under test), from one logSh(uid, true) read. */
	async function appLog(pkg: string | undefined, signal: AbortSignal): Promise<string[] | null> {
		const v = vm;
		if (!v || held) return null;
		const find = () => (pkg ? [d().app, ...d().apps].find((a) => a?.pkg === pkg && knownUid(a)) : d().app);
		if (!knownUid(find())) await (pkg ? readApps() : readApp());
		const app = find();
		if (!knownUid(app)) return null;
		const x = await read(v, logSh(app.uid, true), DUMP_MS, DUMP_MAX, signal);
		if (x?.exitCode !== 0) throw new Error("the log could not be read");
		return x.stdout.split("\n").filter(Boolean);
	}

	/** The readers as the phone, the panel and the live log's app need them now. */
	function sync() {
		if (!vm || held) return;
		const app = d().log.app;
		const want: Record<DebugReader, boolean> = { crash: true, anr: ANR_ALWAYS || open, log: open && knownUid(app) };
		for (const kind of ["crash", "anr", "log"] as const) {
			const r = readers[kind];
			if (r && !want[kind]) void stop(r, open ? "app" : "panel");
			else if (r && kind === "log" && r.uid !== app?.uid) void stop(r, "app");
			if (want[kind] && !readers[kind] && !quit.has(kind)) start(kind);
		}
	}

	function start(kind: DebugReader) {
		const v = vm!;
		const uid = kind === "log" ? d().log.app!.uid : undefined;
		const run: DebugRun = { reader: kind, at: pageMs(), rows: {}, ...(kind === "log" ? { lines: 0 } : {}) };
		runs.push(run);
		const r: Reader = { kind, vm: v, run, abort: new AbortController(), over: false, closing: false, opened: DONE, uid };
		readers[kind] = r;
		const sh = kind === "crash" ? CRASH_SH : kind === "anr" ? ANR_SH : logSh(uid!);
		r.opened = v.spawn(SH, ["-c", sh], { pty: false, user: 0, signal: r.abort.signal }).then((proc) => {
			r.proc = proc;
			if (r.over) return;
			if (kind === "log") live(true);
			void proc.stderr.cancel().catch(() => {});
			void pump(r, proc);
			proc.ended.then((e) => ownEnd(r, whyOf(e)), () => ownEnd(r, "lost"));
		}, () => ownEnd(r, "failed"));
	}

	/** Logcat's Live: on while the log reader runs, else the key is gone (the store's state as it was before). */
	function live(on: boolean) {
		if (!!d().log.live === on) return;
		uiPhoneDebug(phone, (x) => {
			const { live: _was, ...log } = x.log;
			return { log: on ? { ...log, live: true } : log };
		});
	}

	/** A reader that ended on its own: recorded, and left off until afterSnapshot or the panel's open. */
	function ownEnd(r: Reader, why: string) {
		if (r.over) return;
		r.over = true;
		if (r.kind === "log") live(false);
		Object.assign(r.run, { ended: pageMs(), why });
		if (readers[r.kind] === r) delete readers[r.kind];
		quit.add(r.kind);
	}

	/** The page ends `r` for `why`: its connection closed, then END_SH for its session (`sh`: the machine still runs); within endMs. */
	function stop(r: Reader, why: string, sh = true): Promise<void> {
		if (readers[r.kind] === r) delete readers[r.kind];
		if (r.over) return DONE;
		r.over = r.closing = true;
		if (r.kind === "log") live(false);
		Object.assign(r.run, { ended: pageMs(), why });
		r.abort.abort();
		return track(within((async () => {
			await r.opened;
			const pid = r.proc?.pid;
			await r.proc?.close().catch(() => {});
			if (sh && pid !== undefined) await endSh(r.vm, pid);
		})(), endMs));
	}

	/** END_SH for the session reader `pid` led; until one answers, the next snapshot sweeps it again. */
	async function endSh(v: KernelHandle, pid: number) {
		unswept.delete(pid);
		unswept.set(pid, v);
		if (unswept.size > UNSWEPT_MAX) unswept.delete(unswept.keys().next().value!);
		try {
			await v.exec(SH, ["-c", END_SH, "sh", String(pid)], { user: 0, signal: AbortSignal.timeout(endMs) });
			unswept.delete(pid);
		} catch {
			// The machine is gone, or the guest did not answer in time.
		}
	}

	/** The reader's stdout, decoded, to its taker for as long as it lasts; what comes after the page ended it is dropped. */
	async function pump(r: Reader, proc: Subprocess) {
		const reader = proc.stdout.getReader();
		const dec = new TextDecoder();
		const take = r.kind === "crash" ? crashTaker(r) : r.kind === "anr" ? anrTaker(r) : logTaker(r);
		try {
			for (;;) {
				const x = await reader.read();
				if (x.done) break;
				if (r.closing) {
					void reader.cancel().catch(() => {});
					break;
				}
				take.push(dec.decode(x.value, { stream: true }));
			}
			take.push(dec.decode());
		} catch {
			// The connection failed: its end says how.
		}
		take.end();
	}

	/** New crash rows: into the store, counted; a row may name the app under test anew (LAST_APP_SH). */
	function rows(r: Reader, list: readonly CrashRow[]) {
		if (!list.length) return;
		for (const x of list) r.run.rows[x.kind] = (r.run.rows[x.kind] ?? 0) + 1;
		uiCrashes(phone, list);
		void readApp();
	}

	function crashTaker(r: Reader): Taker {
		const feed = crashFeed(now);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const check = () => {
			timer = undefined;
			rows(r, feed.push(""));
			if (feed.pending) timer = setTimeout(check, CHECK_MS);
		};
		return {
			push(text) {
				rows(r, feed.push(text));
				if (feed.pending && !timer) timer = setTimeout(check, CHECK_MS);
			},
			end() {
				clearTimeout(timer);
				rows(r, feed.end());
			},
		};
	}

	function anrTaker(r: Reader): Taker {
		const lines = new LineSplitter();
		const take = (ls: string[]) => {
			for (const l of ls) if (/ am_anr\s*: \[/.test(l)) void anr(r, l);
		};
		return { push: (text) => take(lines.push(text)), end: () => take(lines.end()) };
	}

	/** am_anr's row, with the app's trace when /data/anr has it (read once its file is written; once more if it was not the app's). */
	async function anr(r: Reader, line: string) {
		const at = now(), v = r.vm;
		const pid = /\[\d+,(\d+),/.exec(line)?.[1];
		const fits = (t: string | null) => !!t && !!pid && new RegExp(`\\bsysTid=${pid}\\b`).test(t);
		let trace: string | null = null;
		for (const wait of [traceMs, traceMs * 2]) {
			await sleep(wait);
			if (held || vm !== v) break;
			const x = await read(v, ANR_TRACE_SH);
			trace = x?.exitCode === 0 ? x.stdout : null;
			if (fits(trace)) break;
		}
		const row = anrRow(line, trace, at);
		if (row) rows(r, [row]);
	}

	function logTaker(r: Reader): Taker {
		const lines = new LineSplitter();
		const uid = r.uid!;
		let keep = mark?.uid === uid ? replayFilter(mark) : null, last: number | null = null, first: number | null = null;
		const take = (ls: string[]) => {
			if (readers.log !== r) return;
			const got: LogLine[] = [];
			for (const l of ls) {
				const x = parseLogLine(l);
				if (!x || (keep && !keep(l))) continue;
				got.push(x);
				mark = { ...markAfter(mark?.uid === uid ? mark : null, l), uid };
			}
			r.run.lines = (r.run.lines ?? 0) + got.length;
			if (got.length) addLines(got);
		};
		return {
			push: (text) => {
				// The replay comes at once: output after a pause, or REPLAY_CAP_MS on, is new whatever its stamp says.
				const t = now();
				if ((last !== null && t - last >= REPLAY_GAP_MS) || (first !== null && t - first >= REPLAY_CAP_MS)) keep = null;
				first ??= t;
				last = t;
				take(lines.push(text));
			},
			end: () => take(lines.end()),
		};
	}

	/** Live log lines: to the store at most every LOG_FLUSH_MS (held while paused), the newest LOG_LINES_MAX kept. */
	function addLines(got: LogLine[]) {
		pending.push(...got);
		if (pending.length > LOG_LINES_MAX) pending.splice(0, pending.length - LOG_LINES_MAX);
		if (queued) return;
		queued = true;
		frame(() => {
			queued = false;
			flush();
		});
	}

	function flush() {
		if (!pending.length) return;
		const got = pending;
		pending = [];
		if (d().log.paused) {
			paused.push(...got);
			if (paused.length > LOG_LINES_MAX) paused.splice(0, paused.length - LOG_LINES_MAX);
			return;
		}
		uiPhoneDebug(phone, (x) => ({ log: { ...x.log, lines: [...x.log.lines, ...got].slice(-LOG_LINES_MAX) } }));
	}

	/** The live log now follows `app` (its lines go when the app changes). */
	function logTo(app: AppRef) {
		const moved = d().log.app?.pkg !== app.pkg;
		uiPhoneDebug(phone, (x) => ({ log: { ...x.log, app, ...(moved ? { lines: [] } : {}) } }));
		if (moved) {
			pending = [];
			paused = [];
			mark = null;
		}
	}

	/** The app under test is `app`; the live log follows it unless the person picked another. */
	function setApp(app: AppRef) {
		const cur = d();
		if (cur.app?.pkg !== app.pkg || cur.app.uid !== app.uid) uiPhoneDebug(phone, () => ({ app }));
		if (!picked || cur.log.app?.pkg === app.pkg) logTo(app);
		sync();
	}

	/** LAST_APP_SH: the app installed or updated last by any route (exit 3: none yet, the app under test stays). One at a time. */
	function readApp(): Promise<void> {
		if (appRead) {
			appAgain = true;
			return appRead;
		}
		appRead = (async () => {
			do {
				appAgain = false;
				const v = vm, g = gen;
				if (!v || held) return;
				const x = await read(v, LAST_APP_SH);
				if (!x || vm !== v || held || g !== gen || x.exitCode !== 0) continue;
				const app = parseAppLines(x.stdout)[0];
				if (app) setApp(app);
			} while (appAgain);
		})().finally(() => (appRead = null));
		return appRead;
	}

	/** APPS_SH: the launcher apps, for the live log's picker; one read at a time. */
	function readApps(): Promise<void> {
		appsRead ??= (async () => {
			const v = vm;
			if (!v || held) return;
			const x = await read(v, APPS_SH);
			if (!x || x.exitCode !== 0 || vm !== v) return;
			uiPhoneDebug(phone, () => ({ apps: parseAppLines(x.stdout) }));
		})().finally(() => (appsRead = null));
		return appsRead;
	}

	androidUi.subscribe(() => {
		const now = debugReading(androidUi.get());
		if (now === open) return;
		open = now;
		if (open) {
			quit.clear();
			void readApp();
			void readApps();
		}
		sync();
	});

	return {
		ready(v, n) {
			if (seen !== v) mark = null;
			seen = v;
			if (vm !== v) {
				for (const r of all()) void stop(r, "off", false);
				unswept.clear();
			}
			vm = v;
			phone = n;
			held = false;
			quit.clear();
			sync();
			if (open) {
				void readApp();
				void readApps();
			}
		},
		installed(pkg) {
			gen++;
			picked = false;
			const cur = d();
			setApp(cur.apps.find((a) => a.pkg === pkg) ?? (cur.app?.pkg === pkg ? cur.app : { pkg, uid: -1, label: null }));
			if (open) void readApp();
		},
		pickApp(pkg) {
			const cur = d();
			// The app under test's uid first: LAST_APP_SH read it after the apps list (a reinstall gives a new one).
			const named = [cur.app, ...cur.apps].filter((a): a is AppRef => a?.pkg === pkg);
			const app = named.find(knownUid) ?? named[0];
			if (!app) return;
			picked = app.pkg !== cur.app?.pkg;
			quit.delete("log");
			logTo(app);
			sync();
		},
		pause(on) {
			if (on) flush();
			uiPhoneDebug(phone, (x) => ({ log: { ...x.log, paused: on } }));
			if (on) return;
			const back = [...paused, ...pending];
			paused = [];
			pending = [];
			if (back.length) uiPhoneDebug(phone, (x) => ({ log: { ...x.log, lines: [...x.log.lines, ...back].slice(-LOG_LINES_MAX) } }));
		},
		clear() {
			pending = [];
			paused = [];
			uiPhoneDebug(phone, (x) => ({ log: { ...x.log, lines: [] } }));
		},
		filter(text) {
			uiPhoneDebug(phone, (x) => ({ log: { ...x.log, filter: text } }));
		},
		recentLog,
		appLog,
		crashRows: () => d().crashes,
		async download() {
			const appLog = await recentLog();
			const app = d().app;
			const made = new Date();
			save(new Blob([fullLogText({ rows: d().crashes, app, appLog, made })], { type: "text/plain" }), fullLogName(app, made));
		},
		async beforeSnapshot() {
			held = true;
			reads.abort();
			reads = new AbortController();
			const stops = all().map((r) => stop(r, "snapshot"));
			const sweep = [...unswept].filter(([, v]) => v === vm).map(([pid, v]) => endSh(v, pid));
			await within(Promise.allSettled([...stops, ...sweep, ...settling]), endMs);
		},
		afterSnapshot() {
			if (!held) return;
			held = false;
			quit.clear();
			sync();
		},
		machineEnded() {
			vm = null;
			held = false;
			unswept.clear();
			reads.abort();
			reads = new AbortController();
			for (const r of all()) void stop(r, "off", false);
			quit.clear();
		},
		get runs() {
			return runs;
		},
	};
}
