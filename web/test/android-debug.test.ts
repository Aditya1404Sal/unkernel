// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the Debug panel's session (src/android-debug.ts) without a DOM or a kernel, against a fake machine
// whose readers' output the test pushes: which readers run when (the phone, the panel, ANR_ALWAYS), the live log's
// limits, Pause, Clear and the filter, the snapshot's hooks (every reader's process killed within END_MS, then started
// again), the app under test (installed, else LAST_APP_SH), a reader that ends on its own, Download full log, and what
// the runs hold (counts, never log text). The panel, the tabs and the rail rendered to text; how android.ts wires it.
//
//   node --test web/test/android-debug.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult, PtyEnd } from "../../js/core/tty.ts";
import { LOG_FLUSH_MS, debugSession, type DebugApi } from "../src/android-debug.ts";
import { ANR_ALWAYS, ANR_SH, ANR_TRACE_SH, APPS_SH, CRASH_SH, GAP_MS, LAST_APP_SH, LOG_LINES_MAX, LOG_VIEW_MAX, REPLAY_CAP_MS, REPLAY_GAP_MS, logSh, logView, ownLine } from "../src/android-logcat.ts";
import { END_SH, SH } from "../src/android-term.ts";
import { PHONE_DEBUG_NONE, TERM_NONE, androidUi, crashGroups, debugApi, phoneDebugOf, setDebugApi, uiBottom, uiDebugOpen, uiPhoneDebug, type CrashRow, type DebugUi } from "../src/android-ui.ts";
import { loadTsx } from "./load-tsx.ts";
import { runHooks } from "./run-hooks.ts";

const DEBUG_START: DebugUi = { phone: 0, phones: { 0: PHONE_DEBUG_NONE } };
const enc = (t: string) => new TextEncoder().encode(t);
/** After every microtask and the stream reads they start. */
const tick = () => new Promise<void>((r) => setImmediate(r));
const settle = async () => {
	for (let i = 0; i < 8; i++) await tick();
};
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The crash reader's open rows become whole: their lines read, then the clock past GAP_MS and the session's next look. */
async function quiet(h: { clock: number }) {
	await settle();
	h.clock += GAP_MS + 500;
	await sleep(700);
}

/** A byte stream the test pushes text into. */
function pushable() {
	let ctl!: ReadableStreamDefaultController<Uint8Array>, done = false;
	return {
		stream: new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c), cancel: () => void (done = true) }),
		push: (t: string) => ctl.enqueue(enc(t)),
		end: () => void (done || ((done = true), ctl.close())),
	};
}

/** A fake Subprocess: stdout pushed by the test; done once closed or ended by the test. */
function fakeProc(pid: number) {
	const stdout = pushable(), stderr = pushable();
	let settleEnd!: (e: PtyEnd) => void;
	const p = {
		pid, exitCode: null, version: 1, features: 0, stdout: stdout.stream, stderr: stderr.stream,
		stdin: new WritableStream<Uint8Array | string>(),
		ended: new Promise<PtyEnd>((r) => (settleEnd = r)), closed: 0, done: false,
		kill() {},
		async close() {
			p.closed++;
			p.end({ type: "closed" });
		},
		push: stdout.push,
		end(e: PtyEnd) {
			p.done = true;
			stdout.end();
			stderr.end();
			settleEnd(e);
		},
		async [Symbol.asyncDispose]() {},
	};
	return p;
}
type Proc = ReturnType<typeof fakeProc>;
/** An exec's answer: at once, "never" (until its signal aborts), or when the promise settles. */
type Answer = { stdout?: string; exitCode?: number } | "never" | Promise<{ stdout?: string; exitCode?: number }>;

/** A session on a fake machine: execs answer from `h`'s fields, END_SH ends its pid after `endDelay`, spawn gives a fake
 * reader; the clock is `clock`, and the flush (unless `timer`) and the ANR trace's wait run at once. */
function harness(o: { endMs?: number; timer?: boolean } = {}) {
	const spawns: Array<{ sh: string; file: string; opts: Record<string, unknown>; proc: Proc }> = [];
	const execs: Array<{ sh: string; file: string; user: unknown; signal?: AbortSignal; pid?: string; done: boolean }> = [];
	const h = {
		spawns, execs, clock: 1_000_000, pid: 500, endNever: false, endDelay: 0, dieMs: 0,
		lastApp: { exitCode: 3 } as Answer, apps: { stdout: "dev.debug.check 10098\norg.fossify.notes 10071\n" } as Answer,
		trace: { exitCode: 3 } as Answer, dump: { stdout: "" } as Answer,
		saved: [] as Array<{ blob: Blob; name: string }>,
		/** The running reader of `sh`, else undefined; and every one that ran it. */
		reader: (sh: string) => spawns.filter((s) => s.sh === sh && !s.proc.done).at(-1)?.proc,
		all: (sh: string) => spawns.filter((s) => s.sh === sh),
		ran: (sh: string) => execs.filter((e) => e.sh === sh).length,
		api: null as unknown as DebugApi,
	};
	const aborted = (signal: AbortSignal | undefined, ms: number) => new Promise<never>((_, reject) =>
		signal?.addEventListener("abort", () => (ms ? setTimeout(() => reject(new Error("aborted")), ms) : reject(new Error("aborted")))));
	const answer = async (a: Answer, signal?: AbortSignal): Promise<ExecResult> => {
		if (a === "never") return aborted(signal, h.dieMs);
		const x = await a;
		return { stdout: x.stdout ?? "", stderr: "", exitCode: x.exitCode ?? 0, signal: null };
	};
	const run = async (sh: string, args: string[], signal?: AbortSignal): Promise<ExecResult> => {
		if (sh === END_SH) {
			if (h.endNever) return aborted(signal, 0);
			if (h.endDelay) await sleep(h.endDelay);
			for (const s of spawns) if (s.proc.pid === Number(args[3]) && !s.proc.done) s.proc.end({ type: "signal", signal: 9, coreDumped: false });
			return { stdout: "", stderr: "", exitCode: 0, signal: null };
		}
		if (sh === LAST_APP_SH) return answer(h.lastApp, signal);
		if (sh === APPS_SH) return answer(h.apps, signal);
		if (sh === ANR_TRACE_SH) return answer(h.trace, signal);
		if (sh.startsWith("exec logcat -d ")) return answer(h.dump, signal);
		throw new Error(`unexpected exec: ${sh}`);
	};
	const vm = {
		async exec(file: string, args: string[] = [], opts: { user?: unknown; signal?: AbortSignal } = {}) {
			const sh = args[1] ?? "";
			const e = { sh, file, user: opts.user, signal: opts.signal, pid: args[3], done: false };
			execs.push(e);
			try {
				return await run(sh, args, opts.signal);
			} finally {
				e.done = true;
			}
		},
		async spawn(file: string, args: readonly string[], opts: Record<string, unknown>) {
			const proc = fakeProc(h.pid++);
			spawns.push({ sh: args[1] ?? "", file, opts, proc });
			return proc;
		},
	};
	h.api = debugSession({ now: () => h.clock, endMs: o.endMs ?? 300, save: (blob, name) => void h.saved.push({ blob, name }), traceMs: 0, ...(o.timer ? {} : { frame: (f: () => void) => f() }) });
	return { h, vm: vm as unknown as KernelHandle };
}

/** Opens or closes the panel in the store, as the tile and Close do. */
const panel = (open: boolean) => androidUi.set((s) => ({ bench: { ...s.bench, panel: open ? "debug" : null } }));
const phone0 = () => phoneDebugOf(androidUi.get(), 0);
/** Each test starts with Android running and no Debug state, and ends its session's machine (so an old session never answers a later panel). */
function fresh(t: { after(f: () => void): void }, o: { timer?: boolean } = {}) {
	const closed = (running: boolean) => androidUi.set((s) => ({
		debug: DEBUG_START, bench: { ...s.bench, panel: null, bottom: "logcat", bottomOpen: false }, runningSince: running ? 1 : null, ended: false, receive: null,
		term: running ? { ...TERM_NONE, ready: true } : TERM_NONE,
	}));
	closed(true);
	const x = harness(o);
	t.after(() => {
		x.h.api.machineEnded();
		closed(false);
	});
	return x;
}
const logLines = (from: number, n: number, msg = "line") =>
	Array.from({ length: n }, (_, i) => `12-17 19:56:14.382 10969 10969 I DebugCheck: ${msg} ${from + i}\n`).join("");
const JAVA_CRASH = (pkg: string, pid: number) => [
	`12-17 19:56:21.313 ${pid} ${pid} E AndroidRuntime: FATAL EXCEPTION: main`,
	`12-17 19:56:21.313 ${pid} ${pid} E AndroidRuntime: Process: ${pkg}, PID: ${pid}`,
	`12-17 19:56:21.313 ${pid} ${pid} E AndroidRuntime: java.lang.IllegalStateException: wasmdroid-secret-crash`,
	`12-17 19:56:21.313 ${pid} ${pid} E AndroidRuntime: \tat ${pkg}.Main.onCreate(Main.java:1)`,
	"",
].join("\n");
const AM_ANR = "12-17 19:57:00.571   615 11165 I am_anr  : [0,11109,dev.debug.check,81433351..,Broadcast of Intent { act=ANR flg=0x10400030 cmp=dev.debug.check/.R }]\n";

test("debug: the crash reader starts with the phone; the ANR reader as ANR_ALWAYS says; the log reader while Debug, Logcat or Crashes shows", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	await settle();
	assert.ok(h.reader(CRASH_SH), "the crash reader runs with the phone");
	assert.equal(!!h.reader(ANR_SH), ANR_ALWAYS);
	for (const s of h.spawns) assert.deepEqual([s.file, s.opts.pty, s.opts.user], [SH, false, 0], "as root, on pipes");
	assert.equal(h.reader(logSh(10098)), undefined);
	assert.equal(h.execs.length, 0, "nothing else runs while the panel is closed");
	panel(true);
	await settle();
	assert.deepEqual([h.ran(LAST_APP_SH), h.ran(APPS_SH)], [1, 1], "the panel reads the app under test and the apps");
	const log = h.reader(logSh(10098));
	assert.ok(log, "the log reader follows the app under test's uid");
	assert.equal(phone0().log.live, true, "Live while it runs");
	assert.deepEqual(phone0().log.app, { pkg: "dev.debug.check", uid: 10098, label: null });
	assert.deepEqual(phone0().apps.map((a) => a.pkg), ["dev.debug.check", "org.fossify.notes"]);
	panel(false);
	await settle();
	assert.equal(log.closed, 1, "the panel's close ends the log reader");
	assert.equal(phone0().log.live, undefined, "not Live once it stopped");
	assert.ok(h.execs.some((e) => e.sh === END_SH), "and what is left of its session");
	assert.ok(h.reader(CRASH_SH) && !!h.reader(ANR_SH) === ANR_ALWAYS, "the phone's readers run on");
	const logRun = h.api.runs.find((r) => r.reader === "log")!;
	assert.equal(logRun.why, "panel");
	assert.ok(logRun.ended !== undefined);
	assert.equal(h.spawns.length, ANR_ALWAYS ? 3 : 2);
});

test("debug: the Logcat tab alone streams; closing Debug leaves it streaming; closing the bottom panel stops it", async (t) => {
	const { h, vm } = fresh(t);
	t.after(() => androidUi.set((s) => ({ bench: { ...s.bench, bottom: "logcat", bottomOpen: false } })));
	const bottom = (open: boolean, tab: "logcat" | "crashes" = "logcat") => androidUi.set((s) => ({ bench: { ...s.bench, bottom: tab, bottomOpen: open } }));
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	await settle();
	bottom(true);
	await settle();
	assert.deepEqual([h.ran(LAST_APP_SH), h.ran(APPS_SH)], [1, 1], "the tab reads the app under test and the apps for its picker");
	const log = h.reader(logSh(10098));
	assert.ok(log, "the Logcat tab alone runs the log reader");
	assert.equal(phone0().log.live, true);
	log!.push(logLines(0, 2));
	await settle();
	assert.equal(phone0().log.lines.length, 2, "its lines reach the store");
	panel(true);
	await settle();
	panel(false);
	await settle();
	assert.deepEqual([h.reader(logSh(10098)), log!.closed], [log, 0], "Debug opened and closed: the tab's reader runs on");
	log!.push(logLines(2, 1));
	await settle();
	assert.equal(phone0().log.lines.length, 3, "and streams");
	bottom(true, "crashes");
	await settle();
	assert.equal(h.reader(logSh(10098)), log, "the Crashes tab keeps it too");
	bottom(false);
	await settle();
	assert.equal(log!.closed, 1, "the bottom panel closed, Debug closed: it ends");
	assert.equal(phone0().log.live, undefined);
});

test("debug: the readers of a tab left open wait until Android runs", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	// A restart: the Logcat tab stays open while the new machine comes; its exec path serves before Android runs.
	androidUi.set((s) => ({ runningSince: null, bench: { ...s.bench, bottom: "logcat", bottomOpen: true } }));
	h.api.ready(vm, 0);
	await settle();
	assert.ok(h.reader(CRASH_SH), "the crash reader runs with the phone");
	assert.deepEqual([h.reader(logSh(10098)), h.ran(LAST_APP_SH), h.ran(APPS_SH)], [undefined, 0, 0], "no log reader and no app read before Android runs");
	androidUi.set({ runningSince: 5 });
	await settle();
	assert.deepEqual([h.ran(LAST_APP_SH), h.ran(APPS_SH)], [1, 1]);
	assert.ok(h.reader(logSh(10098)), "Android runs: the tab's reader starts");
	androidUi.set({ ended: true });
	await settle();
	assert.equal(h.reader(logSh(10098)), undefined, "the session's end stops it");
});

/** The Debug parts rendered to text with the store as it is; each file loaded once. */
const parts = new Map<string, Promise<Record<string, unknown>>>();
async function html(file: string, props: Record<string, unknown> = {}, name = file): Promise<string> {
	if (!parts.has(file)) parts.set(file, loadTsx(new URL(`../src/components/android/${file}.tsx`, import.meta.url)));
	const m = await parts.get(file)!;
	return renderToStaticMarkup(createElement(m[name] as (p: Record<string, unknown>) => null, props));
}
/** The crash rows Crashes lists, by their line (the app, then the time), and its folded row of other apps. */
const listed = (page: string) => ({
	rows: [...page.matchAll(/<button type="button" class="dbg-citem"[^>]*><span class="dbg-ctitle">[^<]*<\/span><span class="dbg-cmeta">([^ <]+) · /g)].map((m) => m[1]),
	others: /<button type="button" class="b-fold dbg-cother" aria-expanded="(true|false)"[^>]*>[\s\S]*?(Other apps · \d+)<\/button>/.exec(page)?.slice(1) ?? null,
});
const SYSTEM_CRASH = (pid: number) => [
	`12-17 19:56:22.100 ${pid} ${pid} E AndroidRuntime: *** FATAL EXCEPTION IN SYSTEM PROCESS: main`,
	`12-17 19:56:22.100 ${pid} ${pid} E AndroidRuntime: java.lang.IllegalStateException: system made`,
	`12-17 19:56:22.100 ${pid} ${pid} E AndroidRuntime: \tat com.android.server.Watchdog.run(Watchdog.java:1)`,
	"",
].join("\n");

test("debug: the side panel holds the picker, Device, adb and the foot's Details and Download status", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	const page = await html("DebugPanel");
	const at = (re: RegExp) => page.search(re);
	const order = [
		at(/<h3[^>]*class="b-label"[^>]*>App<\/h3>/), at(/<select[^>]*aria-label="The app Logcat and Crashes show"/),
		at(/<h3[^>]*class="b-label"[^>]*>Device<\/h3>/), at(/data-pane="device"/), at(/data-dev="screen"/),
		at(/<h3[^>]*class="b-label"[^>]*>adb<\/h3>/), at(/data-pane="adb"/), at(/role="switch"[^>]*aria-label="Allow adb"/),
		at(/class="b-panel-foot dbg-foot"/), at(/dbg-statusfile[^>]*>(?:<svg[\s\S]*?<\/svg>)?Download status</), at(/<button id="android-details"[^>]*>Details</),
	];
	assert.ok(order.every((i) => i >= 0), JSON.stringify(order));
	assert.deepEqual([...order].sort((a, b) => a - b), order, "the picker, Device, adb, then the foot's Download status and Details");
	// The picker: the app under test first, then the launcher apps; no other picker in the bottom panel's tabs.
	const options = [...page.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);
	assert.deepEqual(options.slice(0, 2), ["dev.debug.check", "org.fossify.notes"]);
	assert.match(page, /<option value="dev\.debug\.check" selected="">/);
	uiBottom("logcat");
	assert.ok(!/<select/.test(await html("LogPane")), "Logcat has no picker of its own");
	uiBottom("logcat", false);
});

test("debug: the picker filters both Crashes and Logcat", async (t) => {
	const { h, vm } = fresh(t);
	setDebugApi(h.api);
	t.after(() => setDebugApi(null));
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.debug.check", 4001) + JAVA_CRASH("org.fossify.notes", 4002) + SYSTEM_CRASH(615));
	await quiet(h);
	await settle();
	assert.equal(phone0().crashes.length, 3);
	// The app under test is picked: Logcat follows its uid, Crashes lists its rows, the rest under one folded row.
	assert.ok(h.reader(logSh(10098)));
	assert.deepEqual(listed(await html("CrashesPane")), { rows: ["dev.debug.check"], others: ["false", "Other apps · 2"] });
	// The picker's change: Logcat and Crashes both move to the app picked.
	h.api.pickApp("org.fossify.notes");
	await settle();
	assert.deepEqual([!!h.reader(logSh(10071)), h.reader(logSh(10098))], [true, undefined], "the log reader follows the app picked");
	assert.deepEqual(listed(await html("CrashesPane")), { rows: ["org.fossify.notes"], others: ["false", "Other apps · 2"] });
	// The folded row opened: the other apps' rows, system_server's among them, are a press away.
	const d = phone0();
	const opened = listed(await html("CrashesPane", { crashes: d.crashes, app: d.log.app, sel: null, others: true, onSel() {}, onOthers() {} }, "CrashesView"));
	assert.deepEqual(opened, { rows: ["org.fossify.notes", "system_server", "dev.debug.check"], others: ["true", "Other apps · 2"] });
	// No app picked: every row, no folded row.
	const all = listed(await html("CrashesPane", { crashes: d.crashes, app: null, sel: null, others: false, onSel() {}, onOthers() {} }, "CrashesView"));
	assert.deepEqual([all.rows.length, all.others], [3, null]);
	// The picker is the panel's select, and its change is the session's pickApp.
	assert.match(code("../src/components/android/DebugPanel.tsx"), /<select [^\n]*onChange=\{\(e\) => debugApi\(\)\?\.pickApp\(e\.target\.value\)\}/);
});

test("crashes: the tab's count is red and matches the rail's", async (t) => {
	const { h, vm } = fresh(t);
	h.api.ready(vm, 0);
	await settle();
	const counts = async () => [
		/<span class="b-rail-count"[^>]*>(\d+)<\/span>/.exec(await html("Rail"))?.[1] ?? null,
		/<span class="b-tab-n"[^>]*>(\d+)<\/span>/.exec(await html("BottomPanel"))?.[1] ?? null,
	];
	// Two of the app's crashes and one of system_server (a folded row in Crashes): one count, on both.
	h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.debug.check", 4001) + JAVA_CRASH("dev.debug.check", 4002) + SYSTEM_CRASH(615));
	await quiet(h);
	await settle();
	assert.deepEqual(await counts(), ["3", "3"]);
	// The rail's Debug opens its panel only: the count stays until the Crashes tab shows.
	uiDebugOpen(true);
	assert.deepEqual(await counts(), ["3", "3"]);
	uiBottom("crashes");
	assert.deepEqual(await counts(), [null, null], "seen in the Crashes tab");
	uiBottom("logcat");
	h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.debug.check", 4003));
	await quiet(h);
	await settle();
	assert.deepEqual(await counts(), ["1", "1"]);
	// Both counts are the crash red, its fill for white words.
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	for (const sel of ["#android .b-rail-count", "#android .b-tab-n"]) assert.match(bench, new RegExp(`\n${sel.replace(/[.#]/g, "\\$&")} \\{[^}]*\\bbackground: var\\(--err-fill\\);`), sel);
});

test("crashes: while the tab shows, the open crash stays the one being read; each showing opens the newest", async (t) => {
	const was = androidUi.get();
	t.after(() => androidUi.set({ runningSince: was.runningSince, ended: was.ended, term: was.term, receive: was.receive, bench: was.bench, debug: was.debug }));
	const pkg = "dev.debug.check";
	const row = (id: number): CrashRow => ({ id, at: 1_796_923_100_000 + id * 1000, pkg, label: "debug-check", kind: "crash", head: `java.lang.IllegalStateException: ${id}`, text: `java.lang.IllegalStateException: ${id}`, pid: 4000 + id, note: "" });
	const arrives = (id: number) => uiPhoneDebug(0, (d) => ({ crashes: [...d.crashes, row(id)] }));
	androidUi.set({ runningSince: 1, ended: false, term: { ...TERM_NONE, ready: true }, receive: null, debug: { ...DEBUG_START, phones: { 0: { ...PHONE_DEBUG_NONE, log: { ...PHONE_DEBUG_NONE.log, app: { pkg, uid: 10098, label: "debug-check" } } } } } });
	arrives(1);
	uiBottom("crashes");
	const { CrashesPane } = await loadTsx(new URL("../src/components/android/CrashesPane.tsx", import.meta.url));
	const pane = runHooks(CrashesPane as () => null, {});
	t.after(() => pane.unmount());
	/** The open row, as the list marks it. */
	const open = () => Number(/data-id="(\d+)" data-kind="\w+" aria-current="true"/.exec(renderToStaticMarkup(pane.render() as ReturnType<typeof createElement>))?.[1]);
	assert.equal(open(), 1);
	// A newer crash joins the list; the one being read stays open.
	arrives(2);
	assert.equal(open(), 1);
	// The person opens the newer one; the next stays out of its place too.
	((pane.out as { props: { onSel: (id: number) => void } }).props.onSel)(2);
	arrives(3);
	assert.equal(open(), 2);
	// The tab shown again: the newest.
	uiBottom("logcat");
	pane.render();
	uiBottom("crashes");
	assert.equal(open(), 3);
});

test("crashes: the app's own lines are marked", async () => {
	const pkg = "dev.debug.check";
	const text = [
		"FATAL EXCEPTION: main", `Process: ${pkg}, PID: 4001`, "java.lang.NullPointerException: Attempt to invoke 'length()' on a null object",
		`\tat ${pkg}.Actions.run(Actions.java:50)`, `\tat ${pkg}.Main$1.onCreate(Main.java:12)`, "\tat android.app.Activity.performCreate(Activity.java:9002)",
		"      #00 pc 000000000001a2b4  /data/app/~~a1==/dev.debug.check-b2==/lib/arm64/libcheck.so (crash+20)",
		"      #01 pc 0000000000062d50  /apex/com.android.runtime/lib64/bionic/libc.so (abort+168)",
		"\tat dev.debug.checker.Other.run(Other.java:1)",
	].join("\n");
	const row: CrashRow = { id: 1, at: 1_796_923_100_000, pkg, label: "debug-check", kind: "crash", head: "java.lang.NullPointerException: Attempt to invoke 'length()' on a null object", text, pid: 4001, note: "pid 4001 · thread main" };
	const page = await html("CrashesPane", { crashes: [row], app: { pkg, uid: 10098, label: "debug-check" }, sel: null, others: false, onSel() {}, onOthers() {} }, "CrashesView");
	const lines = [...page.matchAll(/<div class="(dbg-[a-z]+)">([\s\S]*?)<\/div>/g)].filter((m) => ["dbg-own", "dbg-at", "dbg-ex", "dbg-tl"].includes(m[1]!)).map((m) => [m[1], m[2]!.trim()]);
	assert.deepEqual(lines.filter(([c]) => c === "dbg-own").map(([, l]) => l), [
		`at ${pkg}.Actions.run(Actions.java:50)`, `at ${pkg}.Main$1.onCreate(Main.java:12)`, "#00 pc 000000000001a2b4  /data/app/~~a1==/dev.debug.check-b2==/lib/arm64/libcheck.so (crash+20)",
	], "the app's frames, Java and native");
	assert.deepEqual(lines.filter(([c]) => c === "dbg-at").length, 3, "the framework's frames and another package's are not");
	assert.deepEqual(lines.filter(([c]) => c === "dbg-ex").map(([, l]) => l), [row.head.replace(/'/g, "&#x27;")], "the exception line");
	assert.equal(ownLine(`\tat ${pkg}.A.b(A.java:1)`, pkg), true);
	assert.equal(ownLine(`\tat ${pkg}er.A.b(A.java:1)`, pkg), false);
	assert.equal(ownLine(`Process: ${pkg}, PID: 1`, pkg), false);
	// Opened, the text starts at its top and shows its first own frame (two lines under its top) when it lies below the
	// box's view. The box is one element for every crash: one left scrolled (432 px) opens the next at its own place too.
	if (!parts.has("CrashesPane")) parts.set("CrashesPane", loadTsx(new URL("../src/components/android/CrashesPane.tsx", import.meta.url)));
	const { showFirstOwn } = await parts.get("CrashesPane")! as unknown as { showFirstOwn: (b: unknown) => void };
	// `ownTop`: the first own frame's place in the text (null: none); the frame moves up as the box scrolls.
	const box = (ownTop: number | null, scrollTop = 0) => {
		const b = { scrollTop, clientHeight: 200, getBoundingClientRect: () => ({ top: 100 }),
			querySelector: () => (ownTop === null ? null : { offsetHeight: 16, getBoundingClientRect: () => ({ top: 100 + ownTop - b.scrollTop }) }) };
		return b;
	};
	for (const [ownTop, from, want] of [[320, 0, 288], [150, 0, 0], [190, 0, 158], [null, 0, 0], [150, 432, 0], [320, 432, 288], [900, 432, 868], [null, 432, 0]] as const) {
		const b = box(ownTop, from);
		showFirstOwn(b);
		assert.equal(b.scrollTop, want, `own frame at ${ownTop}, the box at ${from}`);
	}
	// The pane is hidden until its tab shows (no height): the box scrolls once it has one (a ResizeObserver), once only.
	const { showFirstOwnOnce } = await parts.get("CrashesPane")! as unknown as { showFirstOwnOnce: (b: unknown) => () => void };
	const was = globalThis.ResizeObserver;
	let resized: (() => void) | null = null, stops = 0;
	globalThis.ResizeObserver = class { constructor(cb: () => void) { resized = cb; } observe() {} unobserve() {} disconnect() { stops++; } } as unknown as typeof ResizeObserver;
	try {
		const hidden = { ...box(320), clientHeight: 0 };
		showFirstOwnOnce(hidden);
		assert.equal(hidden.scrollTop, 0, "hidden: not yet");
		hidden.clientHeight = 200;
		resized!();
		assert.deepEqual([hidden.scrollTop, stops], [288, 1], "shown: its first own frame, and the wait ends");
		resized = null;
		const shown = box(320);
		showFirstOwnOnce(shown);
		assert.deepEqual([shown.scrollTop, resized], [288, null], "shown at once: no wait");
	} finally {
		globalThis.ResizeObserver = was;
	}
	assert.match(readFileSync(new URL("../src/components/android/CrashesPane.tsx", import.meta.url), "utf8"), /useLayoutEffect\(\(\) => \(box\.current \? showFirstOwnOnce\(box\.current\) : undefined\), \[row\.id, box\]\);/);
	// The mark is the soft yellow, in both themes.
	const bench = readFileSync(new URL("../src/bench.css", import.meta.url), "utf8");
	assert.match(bench, /\n#android \.dbg-own \{[^}]*background: #fffbeb;/);
	assert.match(bench, /\n:root\[data-theme="dark"\] #android \.dbg-own \{[^}]*background: #[0-9a-f]{6};/);
});

test("debug: the bottom panel does not open by itself on a new crash", async (t) => {
	const { h, vm } = fresh(t);
	h.api.ready(vm, 0);
	await settle();
	for (const [debug, pid] of [[false, 4001], [true, 4002]] as const) {
		panel(debug);
		const before = androidUi.get().bench;
		h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.debug.check", pid));
		await quiet(h);
		await settle();
		assert.deepEqual(androidUi.get().bench, before, debug ? "with Debug open" : "with no panel open");
	}
	assert.deepEqual([phone0().crashes.length, phone0().unseen], [2, 2], "the counts tell");
	assert.match(await html("BottomPanel"), /<div id="pane-crashes" class="b-pane"[^>]* hidden="">/, "Crashes stays hidden");
});

test("liveLog: a flood of 50 000 lines keeps the newest LOG_LINES_MAX and renders at most LOG_VIEW_MAX", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	const log = h.reader(logSh(10098))!;
	const flood = `--------- beginning of main\n${logLines(0, 50_000)}`;
	// Chunks that cut lines in the middle.
	for (let at = 0; at < flood.length; at += 65_531) log.push(flood.slice(at, at + 65_531));
	await settle();
	const lines = phone0().log.lines;
	assert.equal(lines.length, LOG_LINES_MAX);
	assert.deepEqual([lines[0]!.msg, lines.at(-1)!.msg], ["line 45000", "line 49999"]);
	const view = logView(lines, phone0().log.filter);
	assert.deepEqual([view.length, view.at(-1)!.msg], [LOG_VIEW_MAX, "line 49999"]);
	assert.equal(h.api.runs.find((r) => r.reader === "log")!.lines, 50_000);
});

test("liveLog: a flood reaches the store at most about 8 times a second (every LOG_FLUSH_MS)", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const { h, vm } = fresh(t, { timer: true });
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	const log = h.reader(logSh(10098))!;
	let writes = 0, last = phone0().log.lines;
	const off = androidUi.subscribe(() => {
		if (phone0().log.lines !== last) [writes, last] = [writes + 1, phone0().log.lines];
	});
	// 1000 lines in one second, 10 every 10 ms.
	for (let ms = 0; ms < 1000; ms += 10) {
		log.push(logLines(ms, 10));
		await settle();
		t.mock.timers.tick(10);
	}
	t.mock.timers.tick(LOG_FLUSH_MS);
	await settle();
	off();
	assert.equal(LOG_FLUSH_MS, 120);
	assert.equal(phone0().log.lines.length, 1000, "every line arrives");
	assert.ok(writes >= 5 && writes <= Math.ceil(1000 / LOG_FLUSH_MS), `store writes in ~1 s: ${writes}`);
});

test("liveLog: a restarted reader's backlog is not shown again, and Clear stays cleared on reopen", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	const msgs = () => phone0().log.lines.map((l) => l.msg);
	// logcat --uid prints what logd still holds of the app, then follows: each new reader replays it.
	const replay = (n: number) => `--------- beginning of main\n${logLines(0, n)}`;
	h.reader(logSh(10098))!.push(replay(2));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1"]);
	panel(false);
	panel(true);
	await settle();
	h.reader(logSh(10098))!.push(replay(2) + logLines(2, 1));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1", "line 2"], "a reopen: only the new line");
	await h.api.beforeSnapshot();
	h.api.afterSnapshot();
	await settle();
	h.reader(logSh(10098))!.push(replay(3) + logLines(3, 1));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1", "line 2", "line 3"], "a save's restart: only the new line");
	h.api.clear();
	panel(false);
	panel(true);
	await settle();
	h.reader(logSh(10098))!.push(replay(4));
	await settle();
	assert.deepEqual(msgs(), [], "cleared lines stay cleared");
	h.reader(logSh(10098))!.push(logLines(4, 1));
	await settle();
	assert.deepEqual(msgs(), ["line 4"]);
	// Another app's log is a new log: its backlog shows; back on the first app, so does its.
	h.api.pickApp("org.fossify.notes");
	await settle();
	h.reader(logSh(10071))!.push(replay(1));
	await settle();
	assert.deepEqual(msgs(), ["line 0"]);
	h.api.pickApp("dev.debug.check");
	await settle();
	h.reader(logSh(10098))!.push(replay(2));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1"]);
});

/** The test app's line `n` stamped `stamp`: a reader started after a time zone change prints shifted stamps. */
const lineAt = (stamp: string, n: number) => `${stamp} 10969 10969 I DebugCheck: line ${n}\n`;
/** An open panel whose live log took lines 0 and 1 (stamped 19:56), then closed and reopened: a new reader runs. */
async function reopened(t: { after(f: () => void): void }) {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	h.reader(logSh(10098))!.push(lineAt("12-17 19:56:14.382", 0) + lineAt("12-17 19:56:14.390", 1));
	await settle();
	panel(false);
	panel(true);
	await settle();
	return { h, vm, msgs: () => phone0().log.lines.map((l) => l.msg) };
}

test("liveLog: a time zone moved west (the mark an hour after the replay's stamps): a new line after a pause shows", async (t) => {
	const { h, msgs } = await reopened(t);
	h.reader(logSh(10098))!.push(lineAt("12-17 18:56:14.382", 0) + lineAt("12-17 18:56:14.390", 1));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1"], "the replay goes");
	h.clock += REPLAY_GAP_MS;
	h.reader(logSh(10098))!.push(lineAt("12-17 18:57:00.000", 2));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1", "line 2"], "stamped before the mark, and still shown");
});

test("liveLog: a time zone moved west and an app that logs every 100 ms: its new lines show by the cap", async (t) => {
	const { h, msgs } = await reopened(t);
	h.reader(logSh(10098))!.push(lineAt("12-17 18:56:14.382", 0) + lineAt("12-17 18:56:14.390", 1));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1"], "the replay goes");
	const steps = REPLAY_CAP_MS / 100 + 2;
	for (let k = 1; k <= steps; k++) {
		h.clock += 100;
		h.reader(logSh(10098))!.push(lineAt(`12-17 18:56:${String(20 + Math.floor(k / 10)).padStart(2, "0")}.${String((k % 10) * 100).padStart(3, "0")}`, k + 1));
		await settle();
	}
	const shown = msgs().slice(2).map((m) => Number(m.slice(5)) - 1);
	assert.deepEqual(shown, [steps - 2, steps - 1, steps], "from the line at the cap on, all of them");
	assert.equal(REPLAY_CAP_MS, 3000);
});

test("liveLog: a time zone moved east: the replay may show again, but a new line is never hidden", async (t) => {
	const { h, msgs } = await reopened(t);
	h.reader(logSh(10098))!.push(lineAt("12-17 20:56:14.382", 0) + lineAt("12-17 20:56:14.390", 1));
	await settle();
	h.clock += REPLAY_GAP_MS;
	h.reader(logSh(10098))!.push(lineAt("12-17 20:57:00.000", 2));
	await settle();
	assert.equal(msgs().at(-1), "line 2");
	assert.equal(msgs().filter((m) => m === "line 2").length, 1);
});

test("liveLog: a refused Save snapshot (machineEnded, then ready on the same machine) does not show the backlog again", async (t) => {
	const { h, vm, msgs } = await reopened(t);
	h.reader(logSh(10098))!.push(lineAt("12-17 19:56:14.382", 0) + lineAt("12-17 19:56:14.390", 1));
	await settle();
	h.api.machineEnded();
	h.api.ready(vm, 0);
	await settle();
	h.reader(logSh(10098))!.push(lineAt("12-17 19:56:14.382", 0) + lineAt("12-17 19:56:14.390", 1) + lineAt("12-17 19:56:15.000", 2));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1", "line 2"]);
	// Another machine's log is another log: its backlog shows.
	const other = { ...(vm as object) } as unknown as KernelHandle;
	h.api.machineEnded();
	h.api.ready(other, 0);
	await settle();
	h.reader(logSh(10098))!.push(lineAt("12-17 19:56:14.382", 0));
	await settle();
	assert.deepEqual(msgs(), ["line 0", "line 1", "line 2", "line 0"]);
});

test("liveLog: Pause holds new lines until Resume; Clear empties; the filter hides other lines", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	const log = h.reader(logSh(10098))!;
	log.push(logLines(0, 3));
	await settle();
	assert.equal(phone0().log.lines.length, 3);
	h.api.pause(true);
	assert.equal(phone0().log.paused, true);
	log.push(logLines(3, 2));
	await settle();
	assert.equal(phone0().log.lines.length, 3, "held while paused");
	h.api.pause(false);
	assert.deepEqual([phone0().log.paused, phone0().log.lines.map((l) => l.msg)], [false, ["line 0", "line 1", "line 2", "line 3", "line 4"]]);
	h.api.clear();
	assert.equal(phone0().log.lines.length, 0);
	h.api.pause(true);
	log.push(logLines(5, 1));
	await settle();
	h.api.clear();
	h.api.pause(false);
	assert.equal(phone0().log.lines.length, 0, "Clear empties the held lines too");
	log.push(`${logLines(6, 2)}12-17 19:56:14.382 10969 10969 W OkHttp: a(b [x NEEDLE\n`);
	await settle();
	h.api.filter("needle");
	assert.equal(phone0().log.filter, "needle");
	assert.deepEqual(logView(phone0().log.lines, phone0().log.filter).map((l) => l.tag), ["OkHttp"]);
	assert.equal(phone0().log.lines.length, 3, "the filter hides lines; it keeps them");
});

test("debug: beforeSnapshot kills every reader's process within END_MS; afterSnapshot starts the needed readers again", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	const before = [h.reader(CRASH_SH)!, h.reader(logSh(10098))!, ...(ANR_ALWAYS ? [h.reader(ANR_SH)!] : [])];
	assert.ok(before.every(Boolean));
	// A read of the apps on its way when the save starts is cut too.
	h.apps = "never";
	panel(false);
	panel(true);
	await settle();
	const appsRead = h.execs.filter((e) => e.sh === APPS_SH).at(-1)!;
	const running = h.spawns.filter((s) => !s.proc.done).map((s) => s.proc);
	assert.equal(running.length, before.length);
	h.endNever = true;
	const ends = h.ran(END_SH);
	const t0 = Date.now();
	await h.api.beforeSnapshot();
	assert.ok(Date.now() - t0 < 300 + 200, `within END_MS (${Date.now() - t0} ms)`);
	for (const p of running) assert.equal(p.closed, 1, `pid ${p.pid} closed`);
	const pids = h.execs.slice(-running.length).filter((e) => e.sh === END_SH);
	assert.equal(h.ran(END_SH) - ends, running.length, "END_SH for each reader");
	assert.ok(pids.every((e) => e.user === 0));
	assert.equal(appsRead.signal?.aborted, true);
	assert.ok(h.api.runs.filter((r) => r.why === "snapshot").length >= before.length);
	// Until afterSnapshot nothing starts: not the panel, an install or a pick.
	const n = h.spawns.length;
	panel(false);
	panel(true);
	h.api.installed("org.fossify.notes");
	h.api.pickApp("dev.debug.check");
	await settle();
	assert.equal(h.spawns.length, n, "no reader in the snapshot");
	h.endNever = false;
	h.apps = { stdout: "dev.debug.check 10098\norg.fossify.notes 10071\n" };
	h.api.afterSnapshot();
	await settle();
	assert.ok(h.reader(CRASH_SH) && h.reader(logSh(10098)) && !!h.reader(ANR_SH) === ANR_ALWAYS, "the phone's and the open panel's readers again");
	assert.ok(!before.includes(h.reader(CRASH_SH)!), "new processes");
	// A second afterSnapshot (the save's end) starts nothing more.
	const m = h.spawns.length;
	h.api.afterSnapshot();
	await settle();
	assert.equal(h.spawns.length, m);
});

test("debug: beforeSnapshot also waits for a stop and the reads still settling, and sweeps a reader whose END_SH missed", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	// The panel closes just before Save: the live log reader's END_SH is still under way.
	h.endDelay = 150;
	panel(false);
	await settle();
	const logEnd = h.execs.filter((e) => e.sh === END_SH).at(-1)!;
	h.endDelay = 0;
	// Download full log's read, which the snapshot aborts: its program takes a moment to go (and its exec rejects).
	h.dump = "never";
	h.dieMs = 50;
	const file = h.api.download();
	await settle();
	const dump = h.execs.find((e) => e.sh === logSh(10098, true))!;
	await h.api.beforeSnapshot();
	assert.deepEqual([logEnd.done, dump.done], [true, true], "both settled before the snapshot");
	await file;
	assert.match(await h.saved.at(-1)!.blob.text(), /could not be read/, "the file says the log was not read");
	h.dieMs = 0;
	h.api.afterSnapshot();
	panel(true);
	await settle();
	// END_SH that never answers: the next snapshot sweeps that reader's session.
	const pid = String(h.reader(logSh(10098))!.pid);
	h.endNever = true;
	panel(false);
	await sleep(350);
	h.endNever = false;
	const ends = () => h.execs.filter((e) => e.sh === END_SH && e.pid === pid).length;
	assert.equal(ends(), 1);
	await h.api.beforeSnapshot();
	assert.equal(ends(), 2, "swept");
	h.api.afterSnapshot();
	await settle();
	await h.api.beforeSnapshot();
	assert.equal(ends(), 2, "once it answered, not again");
	h.api.afterSnapshot();
});

test("debug: the apps are read one at a time; a pick takes the app under test's newer uid", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	let answer!: (x: { stdout: string }) => void;
	h.apps = new Promise((r) => (answer = r));
	h.api.ready(vm, 0);
	for (let i = 0; i < 3; i++) {
		panel(true);
		panel(false);
	}
	panel(true);
	await settle();
	assert.equal(h.ran(APPS_SH), 1, "fast opens share one read");
	answer({ stdout: "dev.debug.check 10098\norg.fossify.notes 10071\n" });
	await settle();
	assert.deepEqual(phone0().apps.map((a) => a.uid), [10098, 10071]);
	// Reinstalled with a new uid: LAST_APP_SH knows it, the apps list not yet.
	h.lastApp = { stdout: "dev.debug.check 10200\n" };
	h.api.installed("dev.debug.check");
	await settle();
	assert.equal(phone0().app?.uid, 10200);
	h.api.pickApp("org.fossify.notes");
	await settle();
	h.api.pickApp("dev.debug.check");
	await settle();
	assert.ok(h.reader(logSh(10200)), "the pick follows the newer uid");
	assert.equal(h.reader(logSh(10098)), undefined);
});

test("debug: the app under test is the last installed, else LAST_APP_SH, and its rows come first", async (t) => {
	const { h, vm } = fresh(t);
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	assert.equal(h.ran(LAST_APP_SH), 1);
	assert.equal(phone0().app, null, "exit 3: no app under test (every v10.1 phone starts so), not an error");
	assert.equal(h.reader(logSh(10098)), undefined);
	// A row comes: LAST_APP_SH is read again, and now names the app a shell install made.
	h.lastApp = { stdout: "dev.ids.check 10099\n" };
	h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.ids.check", 4001));
	await quiet(h);
	await settle();
	assert.equal(phone0().crashes.length, 1);
	assert.equal(h.ran(LAST_APP_SH), 2, "read when a row comes");
	assert.deepEqual(phone0().app, { pkg: "dev.ids.check", uid: 10099, label: null });
	assert.ok(h.reader(logSh(10099)), "the live log follows it");
	// An install through the page: the app under test at once, its uid from the apps.
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.installed("dev.debug.check");
	assert.equal(phone0().app?.pkg, "dev.debug.check");
	await settle();
	assert.deepEqual(phone0().app, { pkg: "dev.debug.check", uid: 10098, label: null });
	assert.ok(h.reader(logSh(10098)) && !h.reader(logSh(10099)), "the live log moves to the new app");
	h.reader(CRASH_SH)!.push(JAVA_CRASH("org.fossify.notes", 4002) + JAVA_CRASH("dev.debug.check", 4003));
	await quiet(h);
	await settle();
	const g = crashGroups(phone0());
	assert.deepEqual([g.mine.map((r) => r.pid), g.other.map((r) => r.pid).sort()], [[4003], [4001, 4002]]);
	// An install by another route afterwards (adb): LAST_APP_SH names it at the next read.
	h.lastApp = { stdout: "org.fossify.notes 10071\n" };
	panel(false);
	panel(true);
	await settle();
	assert.equal(phone0().app?.pkg, "org.fossify.notes");
});

test("debug: a reader that ends on its own is not restarted until the next afterSnapshot or panel open", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	await settle();
	const first = h.reader(CRASH_SH)!;
	first.end({ type: "exit", code: 1 });
	await settle();
	assert.equal(h.reader(CRASH_SH), undefined);
	assert.equal(h.api.runs.find((r) => r.reader === "crash")!.why, "exit 1");
	h.api.installed("dev.debug.check");
	h.api.pickApp("dev.debug.check");
	await settle();
	assert.equal(h.all(CRASH_SH).length, 1, "not by an install or a pick");
	panel(true);
	await settle();
	assert.equal(h.all(CRASH_SH).length, 2, "the panel's open starts it again");
	h.reader(CRASH_SH)!.end({ type: "signal", signal: 9, coreDumped: false });
	h.reader(logSh(10098))!.end({ type: "lost" });
	await settle();
	assert.deepEqual(h.api.runs.filter((r) => r.ended !== undefined).map((r) => [r.reader, r.why]).slice(-2).sort(), [["crash", "signal 9"], ["log", "lost"]]);
	h.api.pickApp("org.fossify.notes");
	await settle();
	assert.ok(h.reader(logSh(10071)), "a pick is the person's: the log reader starts for the app picked");
	assert.equal(h.all(CRASH_SH).length, 2);
	await h.api.beforeSnapshot();
	h.api.afterSnapshot();
	await settle();
	assert.equal(h.all(CRASH_SH).length, 3, "afterSnapshot starts it again");
});

test("debug: an ANR's row reads the app's trace; machineEnded ends the readers with no guest command", async (t) => {
	const { h, vm } = fresh(t);
	h.trace = { stdout: "file anr_x 590835\n\"main\" prio=5 tid=1 Sleeping\n  | sysTid=11109 nice=-10\n  at dev.debug.check.Actions.run(Actions.java:59)\n\n" };
	h.api.ready(vm, 0);
	await settle();
	h.reader(ANR_SH)!.push(`--------- beginning of events\n${AM_ANR}`);
	await sleep(20);
	await settle();
	assert.equal(h.ran(ANR_TRACE_SH), 1);
	const [row] = phone0().crashes;
	assert.deepEqual([row?.kind, row?.pkg, row?.pid], ["anr", "dev.debug.check", 11109]);
	assert.ok(row!.text.includes("at dev.debug.check.Actions.run(Actions.java:59)"));
	const n = h.execs.length;
	const procs = h.spawns.map((s) => s.proc);
	h.api.machineEnded();
	await settle();
	assert.ok(procs.every((p) => p.done));
	assert.equal(h.execs.length, n, "no END_SH: the machine is gone");
	assert.ok(h.api.runs.every((r) => r.why === "off"));
	panel(true);
	await settle();
	assert.equal(h.spawns.length, procs.length, "no machine, no reader");
});

test("debug: Download full log reads the app's recent log once and saves the crash rows and it as one .txt", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.dump = { stdout: "--------- beginning of main\n12-17 19:56:14.955 10969 10969 I DebugCheck: start pid=10969 uid=10098\n" };
	h.api.ready(vm, 0);
	await settle();
	h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.debug.check", 4003));
	await quiet(h);
	await settle();
	await h.api.download();
	assert.deepEqual(h.execs.filter((e) => e.sh.startsWith("exec logcat")).map((e) => [e.sh, e.user]), [[logSh(10098, true), 0]]);
	assert.equal(h.saved.length, 1);
	const { blob, name } = h.saved[0]!;
	assert.match(name, /^wasmdroid-log-dev\.debug\.check-\d{8}-\d{6}\.txt$/);
	const text = await blob.text();
	const crash = text.indexOf("java.lang.IllegalStateException: wasmdroid-secret-crash"), log = text.indexOf("I DebugCheck: start pid=10969");
	assert.ok(crash > 0 && log > crash, text);
	assert.equal(blob.type, "text/plain");
});

test("debug: runs hold counts only, never a line of log text", async (t) => {
	const { h, vm } = fresh(t);
	h.lastApp = { stdout: "dev.debug.check 10098\n" };
	h.api.ready(vm, 0);
	panel(true);
	await settle();
	h.reader(CRASH_SH)!.push(JAVA_CRASH("dev.debug.check", 4003));
	h.reader(ANR_SH)?.push(AM_ANR);
	h.reader(logSh(10098))!.push(logLines(0, 4, "wasmdroid-secret-line"));
	await quiet(h);
	await settle();
	panel(false);
	await settle();
	const runs = JSON.stringify(h.api.runs);
	for (const secret of ["wasmdroid-secret", "dev.debug.check", "IllegalState", "DebugCheck", "Broadcast"]) assert.ok(!runs.includes(secret), secret);
	for (const r of h.api.runs) assert.deepEqual(Object.keys(r).filter((k) => !["reader", "at", "ended", "why", "rows", "lines"].includes(k)), [], JSON.stringify(r));
	assert.deepEqual(h.api.runs.find((r) => r.reader === "crash")!.rows, { crash: 1 });
	if (ANR_ALWAYS) assert.deepEqual(h.api.runs.find((r) => r.reader === "anr")!.rows, { anr: 1 });
	assert.equal(h.api.runs.find((r) => r.reader === "log")!.lines, 4);
});

test("setDebugApi: the panel's session, as the components reach it", () => {
	const api = debugSession();
	setDebugApi(api);
	assert.equal(debugApi(), api);
	setDebugApi(null);
	assert.equal(debugApi(), null);
	api.machineEnded();
});

/** A source file as text, comments dropped (a comment may name a call). */
const code = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

test("android.ts wires the session: ready with the terminal, every snapshot's hooks, the machine's end, installs, window.android", () => {
	const src = code("../src/android.ts");
	assert.match(src, /const debug = debugSession\(\{ save: \(blob, name\) => void downloadBlob\(blob, name, "log", false, false\) \}\);\nsetDebugApi\(debug\);\npage\.debug = debug\.runs;/);
	assert.match(src, /onBoot\.push\(\(\) => apk\.ready\(vm\), \(\) => files\.ready\(vm\), \(\) => term\.ready\(vm\), \(\) => debug\.ready\(vm, androidUi\.get\(\)\.debug\.phone\), \(\) => deviceSession\.ready\(vm\), \(\) => tweak\(vm\)\)/);
	assert.match(src, /\t\tterm\.ready\(vm\);\n\t\tdebug\.ready\(vm, androidUi\.get\(\)\.debug\.phone\);\n/);
	assert.equal(src.split("debug.machineEnded()").length, src.split("term.machineEnded()").length, "beside each term.machineEnded()");
	assert.equal(src.split("debug.beforeSnapshot()").length - 1, 2, "Save snapshot's hook and Save my phone's");
	assert.match(src, /const goesOn = \(\) => \{\n\s*touch\.saving = false;\n\s*debug\.afterSnapshot\(\);\n\s*netSession\.afterSnapshot\(\);\n\s*adb\.afterSnapshot\(snap\);\n\s*agent\.afterSnapshot\(\);\n\s*\};/);
	assert.match(src, /installed: \(pkg\) => debug\.installed\(pkg\)/);
	assert.ok(!/debug\.runs\.\w|JSON\.stringify\(debug/.test(src), "the runs go to window.android as they are");
});

test("the panes read only what they show, and their rows are memoized, so a log flush does not redraw Crashes", () => {
	const pane = code("../src/components/android/LogPane.tsx");
	for (const field of ["log", "app"]) assert.match(pane, new RegExp(`useAndroidUi\\(\\(s\\) => phoneDebugOf\\(s\\)\\.${field}\\)`), field);
	assert.match(pane, /const LogRow = memo\(/);
	const crashes = code("../src/components/android/CrashesPane.tsx");
	for (const field of ["crashes", "log.app"]) assert.match(crashes, new RegExp(`useAndroidUi\\(\\(s\\) => phoneDebugOf\\(s\\)\\.${field.replace(".", "\\.")}\\)`), field);
	assert.match(crashes, /const Crash = memo\(/);
	for (const src of [pane, crashes]) assert.ok(!/useAndroidUi\(\(s\) => phoneDebugOf\(s\)\)/.test(src), "never the whole PhoneDebug");
});

test("the bottom panel: Logcat is LogPane's tab, Crashes CrashesPane's; Crashes has Download full log", () => {
	const bottom = code("../src/components/android/BottomPanel.tsx");
	assert.match(bottom, /<div id="pane-logcat" className="b-pane" data-pane="logcat" role="region" aria-label=\{BOTTOM_TABS\.logcat\} hidden=\{!logcat\}>\{logcat && <LogPane \/>\}<\/div>/);
	assert.match(bottom, /<div id="pane-crashes" className="b-pane" data-pane="crashes" role="region" aria-label=\{BOTTOM_TABS\.crashes\} hidden=\{!crashTab\}><CrashesPane \/><\/div>/);
	const crashes = code("../src/components/android/CrashesPane.tsx");
	assert.match(crashes, /debugApi\(\)\?\.download\(\)/);
	assert.match(crashes, /className="b-btn small dbg-dl"/);
	const pane = code("../src/components/android/LogPane.tsx");
	for (const call of ["pause(", "clear()", "filter("]) assert.ok(pane.includes(call), call);
	assert.ok(!pane.includes("pickApp("), "the picker is Debug's");
	// Live (its green dot) only while the reader runs; else Off, the dot dim.
	assert.match(pane, /const live = useAndroidUi\(\(s\) => !!phoneDebugOf\(s\)\.log\.live\);/);
	assert.match(pane, /<span className="dbg-live" data-paused=\{log\.paused \|\| !live \|\| undefined\}>/);
	assert.match(pane, /\{log\.paused \? LOG_PAUSED : live \? LOG_LIVE : LOG_OFF\}/);
	assert.match(pane, /logView\(/);
	assert.match(pane, /role="log"/);
});

test("appLog: a named app's lines by its uid, else the app under test's; an unknown app is null", async (t) => {
	const { h, vm } = fresh(t);
	h.dump = { stdout: "12-17 19:56:14.382 1 1 I T: a\n\n12-17 19:56:14.383 1 1 I T: b\n" };
	h.api.ready(vm, 0);
	await settle();
	const s = new AbortController().signal;
	assert.deepEqual(await h.api.appLog("org.fossify.notes", s), ["12-17 19:56:14.382 1 1 I T: a", "12-17 19:56:14.383 1 1 I T: b"]);
	assert.equal(await h.api.appLog("no.such.app", s), null);
	assert.equal(await h.api.appLog(undefined, s), null, "no app under test yet");
	h.api.installed("dev.debug.check");
	await settle();
	assert.equal((await h.api.appLog(undefined, s))?.length, 2);
});
