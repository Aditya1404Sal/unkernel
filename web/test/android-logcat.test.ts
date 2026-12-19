// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the Debug panel's log reading (src/android-logcat.ts) without a DOM or a kernel: the guest scripts
// (verbatim, and they parse under this machine's sh), the crash buffer's rows (crashFeed: a Java crash, a native crash
// and its tombstone on Android 17 and 15, crashes interleaved and cut across chunks, a process that is no app), the
// "not responding" rows (anrRow), the live log's lines (parseLogLine, lineMatches, logView), the apps' lines
// (parseAppLines) and the downloaded file (fullLogText, fullLogName). The fixtures are the test app's own lines from
// Android 17 and 15, masked.
//
//   node --test web/test/android-logcat.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	ANR_ALWAYS, ANR_SH, ANR_TRACE_SH, APPS_SH, CRASH_SH, CRASH_TEXT_MAX, GAP_MS, LAST_APP_SH, LINE_CHARS, LOG_LINES_MAX, LOG_VIEW_MAX, NATIVE_WAIT_MS, anrRow, crashFeed,
	fullLogName, fullLogText, lineMatches, logSh, logView, markAfter, parseAppLines, parseLogLine, replayFilter, type LogMark,
} from "../src/android-logcat.ts";
import { PHONE_DEBUG_NONE, crashGroups, type CrashRow, type LogLine } from "../src/android-ui.ts";

/** The Java crash as CRASH_SH printed it (Android 17, a receiver's NullPointerException). */
const JAVA = `--------- beginning of crash
12-17 19:56:21.313 11006 11006 E AndroidRuntime: FATAL EXCEPTION: main
12-17 19:56:21.313 11006 11006 E AndroidRuntime: Process: dev.debug.check, PID: 11006
12-17 19:56:21.313 11006 11006 E AndroidRuntime: java.lang.RuntimeException: Unable to start receiver dev.debug.check.R
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.app.ActivityThread.handleReceiver(ActivityThread.java:5393)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.app.ActivityThread.-$$Nest$mhandleReceiver(ActivityThread.java:0)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.app.ActivityThread$H.handleMessage(ActivityThread.java:2786)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.os.Handler.dispatchMessageImpl(Handler.java:142)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.os.Handler.dispatchMessage(Handler.java:125)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.os.Looper.loopOnce(Looper.java:296)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.os.Looper.loop(Looper.java:397)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat android.app.ActivityThread.main(ActivityThread.java:9523)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat java.lang.reflect.Method.invoke(Native Method)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat com.android.internal.os.RuntimeInit$MethodAndArgsCaller.run(RuntimeInit.java:575)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat com.android.internal.os.ZygoteInit.main(ZygoteInit.java:939)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: Caused by: java.lang.NullPointerException: Attempt to invoke virtual method 'int java.lang.String.length()' on a null object reference
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat dev.debug.check.Actions.run(Actions.java:50)
12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat dev.debug.check.R.onReceive(R.java:15)
`;
/** The messages of a fixture's lines (the text after `TAG: `), as a row's text holds them. */
const msgs = (fixture: string) => fixture.split("\n").filter((l) => /^\d\d-\d\d /.test(l)).map((l) => l.slice(l.indexOf(": ", 33) + 2));

/** A native crash as CRASH_SH printed it: libc's line, then crash_dump's tombstone (its own pid), Android 17's or 15's. */
function native(o: { v: 15 | 17; pid?: number; dump?: number; pkg?: string; frames?: number }): string {
	const { v, pid = 11057, dump = 11072, pkg = "dev.debug.check", frames = v === 17 ? 66 : 70 } = o;
	const name = pkg.slice(-15);
	const t = (ms: string, p: number, tag: string, msg: string) => `12-17 19:56:${ms} ${String(p).padStart(5)} ${String(p).padStart(5)} F ${tag.padEnd(8)}: ${msg}`;
	const d = (msg: string) => t("30.271", dump, "DEBUG", msg);
	const lines = [
		t("29.440", pid, "libc", `Fatal signal 11 (SIGSEGV), code 0 (SI_USER) in tid ${pid} (${name}), pid ${pid} (${name})`),
		d("*** *** *** *** *** *** *** *** *** *** *** *** *** *** *** ***"),
		d(v === 17 ? "LineageOS Version: '24.0-20261129-jqssun-virtio_arm64only'" : "LineageOS Version: '22.2-20251011-jqssun-virtio_arm64only'"),
		d("Build fingerprint: 'VirtIO/lineage_virtio_arm64only/virtio_arm64only:17/CP2A.260605.016/eng.root:user/test-keys'"),
		d("ABI: 'arm64'"),
		d("Timestamp: 2026-12-17 19:56:29.72798494..+0000"),
		d(`Cmdline: ${pkg}`),
		d(v === 17 ? `pid: ${pid}, ppid: 412, tid: ${pid}, name: ${name}  >>> ${pkg} <<<` : `pid: ${pid}, tid: ${pid}, name: ${name}  >>> ${pkg} <<<`),
		d("uid: 10098"),
		d("signal 11 (SIGSEGV), code 0 (SI_USER), fault addr --------"),
		d("    x0  00000000..  x1  00000000..  x2  00000000..  x3  00000000.."),
		d("    lr  0000fff1..  sp  0000ffff..  pc  0000fff3..  pst 00000000.."),
		d(`${frames} total frames`),
		d("backtrace:"),
		...Array.from({ length: frames }, (_, i) => d(`      #${String(i).padStart(2, "0")} pc 00000000..  /apex/com.android.runtime/lib64/bionic/libc.so (kill+8) (BuildId: 276047d7..)`)),
	];
	return `${lines.join("\n")}\n`;
}

/** Text cut into chunks of `n` characters (lines split in the middle). */
const chunks = (text: string, n: number) => Array.from({ length: Math.ceil(text.length / n) }, (_, i) => text.slice(i * n, i * n + n));

test("the guest scripts are verbatim and parse under this machine's sh", () => {
	assert.equal(CRASH_SH, `exec logcat -b crash -v threadtime -T "$(date '+%s').000"`);
	assert.equal(ANR_SH, `exec logcat -b events -v threadtime -T "$(date '+%s').000" -s am_anr`);
	assert.equal(ANR_TRACE_SH, `f=$(ls -t /data/anr 2>/dev/null | head -n 1); [ -n "$f" ] || exit 3; echo "file $f $(stat -c %s "/data/anr/$f")"; sed -n '/^"main"/,/^$/p' "/data/anr/$f" | head -n 60`);
	assert.equal(LAST_APP_SH, 'o=$(ls -dt /data/app/~~*/ 2>/dev/null | head -n 1); [ -n "$o" ] || exit 3; for d in "$o"*/; do p=${d%/}; p=${p##*/}; p=${p%%-*}; echo "$p $(stat -c %u /data/data/$p 2>/dev/null)"; done');
	assert.equal(APPS_SH, 'cmd package query-activities --brief --components -a android.intent.action.MAIN -c android.intent.category.LAUNCHER | while IFS=/ read -r p a; do case "$p" in *.*) echo "$p $(stat -c %u /data/data/$p 2>/dev/null)";; esac; done | sort -u');
	// No count with --uid: logcat takes the last N lines of every app before the uid filter.
	assert.equal(logSh(10098), "exec logcat -v threadtime --uid=10098");
	assert.equal(logSh(10098, true), "exec logcat -d -v threadtime --uid=10098");
	for (const bad of [0, -1, 1.5, Number.NaN]) assert.throws(() => logSh(bad), RangeError, String(bad));
	for (const [name, sh] of Object.entries({ CRASH_SH, ANR_SH, ANR_TRACE_SH, LAST_APP_SH, APPS_SH, LOG: logSh(10098), DUMP: logSh(10098, true) })) {
		const r = spawnSync("/bin/sh", ["-n", "-c", sh], { encoding: "utf8" });
		assert.equal(r.status, 0, `${name}: ${r.stderr}`);
	}
	assert.equal(ANR_ALWAYS, true, "the waiting ANR reader forks nothing and uses no CPU at idle");
	assert.deepEqual([LOG_LINES_MAX, LOG_VIEW_MAX, LINE_CHARS, CRASH_TEXT_MAX], [5000, 1000, 2000, 65536]);
});

test('crashFeed: a Java crash is one "crash" row with its process, pid, exception line and full text', () => {
	let clock = 5000;
	const feed = crashFeed(() => clock);
	assert.deepEqual(feed.push(JAVA), [], "no end marker: the row waits for a quiet moment");
	assert.equal(feed.pending, true);
	clock += GAP_MS - 1;
	assert.deepEqual(feed.push(""), [], "too soon");
	clock += 1;
	const rows = feed.push("");
	assert.equal(rows.length, 1);
	const r = rows[0]!;
	assert.deepEqual([r.kind, r.pkg, r.pid, r.at, r.label], ["crash", "dev.debug.check", 11006, 5000, null]);
	assert.equal(r.head, "java.lang.RuntimeException: Unable to start receiver dev.debug.check.R");
	assert.equal(r.text, msgs(JAVA).join("\n"));
	assert.ok(r.text.startsWith("FATAL EXCEPTION: main\nProcess: dev.debug.check, PID: 11006\n"));
	assert.ok(r.text.includes("\tat dev.debug.check.R.onReceive(R.java:15)"));
	assert.equal(r.note, "pid 11006 · thread main");
	assert.equal(feed.pending, false);
	assert.deepEqual(feed.end(), []);
});

test("crashFeed: a Java crash whose entries come a second apart (a loaded guest) stays one row", () => {
	let clock = 0;
	const feed = crashFeed(() => clock);
	const [head, ...rest] = JAVA.split("\n").filter((l) => l.startsWith("12-"));
	assert.deepEqual(feed.push(`${head}\n`), []);
	clock += 1000;
	assert.deepEqual(feed.push(""), [], "still open");
	assert.deepEqual(feed.push(`${rest.join("\n")}\n`), []);
	clock += GAP_MS;
	const [r] = feed.push("");
	assert.equal(r?.text, msgs(JAVA).join("\n"));
	assert.equal(r?.pkg, "dev.debug.check");
	assert.ok(GAP_MS >= 1000 && GAP_MS <= 2000, String(GAP_MS));
});

test("crashFeed: end() gives the rows still open; the text is cut to CRASH_TEXT_MAX", () => {
	const feed = crashFeed(() => 1);
	const long = Array.from({ length: 200 }, (_, i) => `12-17 19:56:21.313 11006 11006 E AndroidRuntime: \tat x.Y.z${i}(${"a".repeat(600)}.java:1)`).join("\n");
	feed.push(`${JAVA}${long}\n`);
	const [r] = feed.end();
	assert.ok(r && r.text.length === CRASH_TEXT_MAX, String(r?.text.length));
	assert.equal(r.kind, "crash");
});

test('crashFeed: a native crash is one "native" row named by its >>> pkg <<< line and its signal', () => {
	for (const v of [17, 15] as const) {
		let clock = 9000;
		const feed = crashFeed(() => clock);
		const text = native({ v });
		const [first, ...rest] = text.split("\n");
		assert.deepEqual(feed.push(`${first}\n`), [], "libc's line waits for crash_dump's tombstone");
		clock += 900;
		const rows = feed.push(rest.join("\n"));
		assert.equal(rows.length, 1, `${v}: the tombstone's last frame ends it`);
		const r = rows[0]!;
		assert.deepEqual([r.kind, r.pkg, r.pid, r.at], ["native", "dev.debug.check", 11057, 9000], String(v));
		assert.equal(r.head, "signal 11 (SIGSEGV), code 0 (SI_USER), fault addr --------");
		assert.equal(r.note, "pid 11057 · SIGSEGV");
		assert.equal(r.text, msgs(text).join("\n"));
		assert.ok(r.text.startsWith("Fatal signal 11 (SIGSEGV)"));
		assert.equal(feed.pending, false, String(v));
	}
});

test("crashFeed: a tombstone joins its app by the >>> pkg <<< line; libc's line alone becomes a row after NATIVE_WAIT_MS", () => {
	let clock = 0;
	const feed = crashFeed(() => clock);
	// A long package: the kernel's name for the process is cut to its last 15 characters, the tombstone has it whole.
	const text = native({ v: 17, pkg: "com.example.longer.myapp" });
	const rows = feed.push(text);
	assert.deepEqual(rows.map((r) => [r.pkg, r.pid]), [["com.example.longer.myapp", 11057]]);
	// A tombstone with no libc line before it (the reader started in between) is a row of its own.
	const tomb = native({ v: 15, pid: 4242, dump: 4250 }).split("\n").slice(1).join("\n");
	assert.deepEqual(feed.push(tomb).map((r) => [r.kind, r.pkg, r.pid, r.head]), [["native", "dev.debug.check", 4242, "signal 11 (SIGSEGV), code 0 (SI_USER), fault addr --------"]]);
	// libc's line with no tombstone: a row of its own once NATIVE_WAIT_MS passed.
	feed.push("12-17 19:57:00.000  5150  5150 F libc    : Fatal signal 6 (SIGABRT), code -1 (SI_QUEUE) in tid 5150 (org.fossify.notes), pid 5150 (org.fossify.notes)\n");
	clock += NATIVE_WAIT_MS - 1;
	assert.deepEqual(feed.push(""), []);
	clock += 1;
	const [alone] = feed.push("");
	assert.deepEqual([alone?.kind, alone?.pkg, alone?.pid, alone?.head, alone?.note], ["native", "org.fossify.notes", 5150, "Fatal signal 6 (SIGABRT), code -1 (SI_QUEUE)", "pid 5150 · SIGABRT"]);
});

test("crashFeed: interleaved crashes split mid-line give two whole rows", () => {
	let clock = 100;
	const feed = crashFeed(() => clock);
	const a = JAVA.split("\n").filter((l) => l.startsWith("12-"));
	const b = native({ v: 15, pid: 9870, dump: 9885, pkg: "org.fossify.notes", frames: 4 }).split("\n").filter(Boolean);
	const mixed: string[] = ["--------- beginning of crash"];
	for (let i = 0; i < Math.max(a.length, b.length); i++) mixed.push(...(a[i] ? [a[i]!] : []), ...(b[i] ? [b[i]!] : []));
	const rows: CrashRow[] = [];
	for (const c of chunks(`${mixed.join("\n")}\n`, 13)) rows.push(...feed.push(c));
	clock += GAP_MS;
	rows.push(...feed.push(""), ...feed.end());
	assert.equal(rows.length, 2);
	const java = rows.find((r) => r.kind === "crash")!, nat = rows.find((r) => r.kind === "native")!;
	assert.equal(java.text, msgs(JAVA).join("\n"));
	assert.deepEqual([java.pkg, java.pid], ["dev.debug.check", 11006]);
	assert.equal(nat.text, b.map((l) => l.slice(l.indexOf(": ", 33) + 2)).join("\n"));
	assert.deepEqual([nat.pkg, nat.pid], ["org.fossify.notes", 9870]);
	assert.notEqual(java.id, nat.id);
});

test("crashFeed: a process that is no app is listed under Other apps by its process name", () => {
	const feed = crashFeed(() => 1);
	const daemon = native({ v: 17, pid: 700, dump: 710, pkg: "/system/bin/surfaceflinger", frames: 2 });
	const system = [
		"12-17 20:00:00.000   612  1400 E AndroidRuntime: *** FATAL EXCEPTION IN SYSTEM PROCESS: android.bg",
		"12-17 20:00:00.000   612  1400 E AndroidRuntime: java.lang.IllegalStateException: boom",
		"12-17 20:00:00.000   612  1400 E AndroidRuntime: \tat com.android.server.Foo.bar(Foo.java:1)",
	].join("\n");
	const other = JAVA.replaceAll("11006", "12001").replace("Process: dev.debug.check,", "Process: dev.debug.check:remote,");
	const rows = [...feed.push(`${daemon}${system}\n${other}`), ...feed.end()];
	assert.deepEqual(rows.map((r) => [r.kind, r.pkg, r.pid]).sort(), [
		["crash", "dev.debug.check", 12001],
		["crash", "system_server", 612],
		["native", "/system/bin/surfaceflinger", 700],
	]);
	assert.equal(rows.find((r) => r.pid === 612)!.head, "java.lang.IllegalStateException: boom");
	assert.equal(rows.find((r) => r.pid === 612)!.note, "pid 612 · thread android.bg");
	const g = crashGroups({ ...PHONE_DEBUG_NONE, app: { pkg: "dev.debug.check", uid: 10098, label: null }, crashes: rows });
	assert.deepEqual(g.mine.map((r) => r.pid), [12001], "the app's other process is the app");
	assert.deepEqual(g.other.map((r) => r.pkg).sort(), ["/system/bin/surfaceflinger", "system_server"]);
});

const AM_ANR_17 = "12-17 19:57:00.571   615 11165 I am_anr  : [0,11109,dev.debug.check,81433351..,Broadcast of Intent { act=ANR flg=0x10400030 cmp=dev.debug.check/.R }]";
const AM_ANR_15 = "12-17 20:08:51.492   522  9990 I am_anr  : [0,9920,dev.debug.check,81426797..,Broadcast of Intent { act=ANR flg=0x10400030 cmp=dev.debug.check/.R }]";
const TRACE = `file anr_NNNN-NN-NN-NN-NN-NN-NNN 590835
"main" prio=5 tid=1 Sleeping
  | group="main" sCount=1 ucsCount=0 flags=1 obj=0x715f0f78 self=0xb400fff1..
  | sysTid=11109 nice=-10 cgrp=default sched=0/0 handle=0xfff3f915..
  | state=S schedstat=( 0 0 0 ) utm=57 stm=6 core=3 HZ=100
  at java.lang.Thread.sleep(Native method)
  - sleeping on <0x09a1782c> (a java.lang.Object)
  at android.os.SystemClock.sleep(SystemClock.java:144)
  at dev.debug.check.Actions.run(Actions.java:59)
  at dev.debug.check.R.onReceive(R.java:15)
  at android.app.ActivityThread.main(ActivityThread.java:9523)

`;

test("anrRow: am_anr names the app and its reason; the trace's main thread is in the text", () => {
	const r = anrRow(AM_ANR_17, TRACE, 7000)!;
	const reason = "Broadcast of Intent { act=ANR flg=0x10400030 cmp=dev.debug.check/.R }";
	assert.deepEqual([r.kind, r.pkg, r.pid, r.at, r.head, r.note], ["anr", "dev.debug.check", 11109, 7000, reason, "pid 11109"]);
	assert.ok(r.text.startsWith(`ANR in dev.debug.check\nPID: 11109\nReason: ${reason}\n\n"main" prio=5 tid=1 Sleeping\n`), r.text);
	assert.ok(r.text.includes("  at dev.debug.check.Actions.run(Actions.java:59)"));
	assert.ok(!r.text.includes("file anr_"), "the file's name line is not the app's");
	assert.ok(!r.text.endsWith("\n"));
	// No trace, or another process's (its main thread's sysTid is not the pid): the event alone.
	assert.equal(anrRow(AM_ANR_17, null, 1)!.text, `ANR in dev.debug.check\nPID: 11109\nReason: ${reason}`);
	assert.equal(anrRow(AM_ANR_15, TRACE, 1)!.text, `ANR in dev.debug.check\nPID: 9920\nReason: ${reason}`);
	assert.equal(anrRow(AM_ANR_17, "file anr_x 3\n", 1)!.text, `ANR in dev.debug.check\nPID: 11109\nReason: ${reason}`);
	// A reason with commas keeps them; a line that is no am_anr is no row.
	assert.equal(anrRow(AM_ANR_17.replace("Broadcast of", "Input dispatching timed out (a, b, c). Broadcast of"), null, 1)!.head, `Input dispatching timed out (a, b, c). ${reason}`);
	for (const no of ["--------- beginning of events", "12-17 19:57:00.571   615 11165 I am_proc_died: [0,11109,dev.debug.check,900,17]", "12-17 19:57:00.571   615 11165 I am_anr  : [0,x]", "junk"])
		assert.equal(anrRow(no, null, 1), null, no);
});

test("parseLogLine: threadtime lines; a line over LINE_CHARS is cut", () => {
	const ls = [
		"--------- beginning of main",
		"12-17 19:56:14.382 10969 10969 I Zygote  : Process 10969 created for dev.debug.check",
		"--------- beginning of system",
		"12-17 19:56:14.955 10969 10969 I DebugCheck: start pid=10969 uid=10098",
		"12-17 19:56:15.027  9801  9801 W DebugCheck: a: b: c",
		"12-17 19:56:15.028  9801  9801 D DebugCheck: ",
	].map(parseLogLine);
	assert.deepEqual(ls.map((l) => l && [l.time, l.level, l.tag, l.msg]), [
		null, ["19:56:14.382", "I", "Zygote", "Process 10969 created for dev.debug.check"], null,
		["19:56:14.955", "I", "DebugCheck", "start pid=10969 uid=10098"], ["19:56:15.027", "W", "DebugCheck", "a: b: c"], ["19:56:15.028", "D", "DebugCheck", ""],
	]);
	const ids = ls.filter((l): l is LogLine => !!l).map((l) => l.id);
	assert.ok(ids.every((id, i) => i === 0 || id > ids[i - 1]!), "ids increase");
	const long = parseLogLine(`12-17 19:56:15.027  9801  9801 I DebugCheck: ${"x".repeat(5000)}`)!;
	assert.ok(long.msg.length > 1900 && long.msg.length <= LINE_CHARS, String(long.msg.length));
	// A cut never splits a surrogate pair (here the cut falls between its halves).
	const emoji = parseLogLine(`12-17 19:56:15.027  9801  9801 I Ta: ${"😀".repeat(3000)}`)!;
	assert.ok(!/[\ud800-\udbff]$/.test(emoji.msg) && emoji.msg.length % 2 === 0, String(emoji.msg.length));
	for (const junk of ["", "read: unexpected EOF!", "12-17 19:56:15.027 x"]) assert.equal(parseLogLine(junk), null, junk);
});

const line = (tag: string, msg: string): LogLine => ({ id: 1, time: "12:00:00.000", level: "I", tag, msg });

test('lineMatches: plain text, "a(b" and "[x" match literally, case ignored', () => {
	const l = line("OkHttp", "--> GET https://api.example.com/v1/feed a(b [x");
	for (const f of ["", "  ", "okhttp", "GET HTTPS", "a(b", "[x", "feed a(b"]) assert.equal(lineMatches(l, f), true, f);
	for (const f of ["a(c", "[y", ".*", "x]"]) assert.equal(lineMatches(l, f), false, f);
	assert.equal(lineMatches(line("Glide", "thumb"), "glide"), true, "the tag counts");
});

test("logView: the newest LOG_VIEW_MAX lines that match, oldest first", () => {
	const lines = Array.from({ length: 3000 }, (_, i): LogLine => ({ id: i, time: "", level: "I", tag: i % 2 ? "odd" : "even", msg: String(i) }));
	const all = logView(lines, "");
	assert.deepEqual([all.length, all[0]!.id, all.at(-1)!.id], [LOG_VIEW_MAX, 2000, 2999]);
	const odd = logView(lines, "ODD");
	assert.deepEqual([odd.length, odd[0]!.id, odd.at(-1)!.id], [1000, 1001, 2999]);
	assert.deepEqual(logView(lines.slice(0, 5), "even").map((l) => l.id), [0, 2, 4]);
});

test("parseAppLines: pkg uid lines; a package with no data folder has no uid yet (-1)", () => {
	assert.deepEqual(parseAppLines("dev.debug.check 10098\norg.fossify.notes 10071\ncom.x.nodata \n\n"), [
		{ pkg: "dev.debug.check", uid: 10098, label: null }, { pkg: "org.fossify.notes", uid: 10071, label: null }, { pkg: "com.x.nodata", uid: -1, label: null },
	]);
	assert.deepEqual(parseAppLines("bad name 1\n"), []);
});

const APP_LOG = `--------- beginning of main
12-17 19:56:14.382 10969 10969 I Zygote  : Process 10969 created for dev.debug.check
12-17 19:56:14.955 10969 10969 I DebugCheck: start pid=10969 uid=10098
`;

test("fullLogText: the crash rows' full text, then the app's recent log", () => {
	const made = new Date(2026, 11, 18, 12, 4, 5);
	const app = { pkg: "dev.debug.check", uid: 10098, label: null };
	const mine = anrRow(AM_ANR_17, TRACE, new Date(2026, 11, 18, 11, 58, 0).getTime())!;
	const other: CrashRow = { ...mine, id: mine.id + 100, pkg: "org.fossify.notes", kind: "crash", at: new Date(2026, 11, 18, 12, 1, 0).getTime(), text: "FATAL EXCEPTION: main\nProcess: org.fossify.notes, PID: 5", note: "pid 5 · thread main" };
	const text = fullLogText({ rows: [other, mine], app, appLog: APP_LOG, made });
	const at = (s: string) => {
		const i = text.indexOf(s);
		assert.ok(i >= 0, s);
		return i;
	};
	assert.ok(text.startsWith("wasmdroid log of dev.debug.check, made 2026-12-18 12:04:05 on this computer's clock\n"), text.slice(0, 120));
	assert.ok(at("2026-12-18 11:58:00  Not responding  dev.debug.check  pid 11109") < at(mine.text), "a row's head line, then its text");
	assert.ok(at(mine.text) < at("2026-12-18 12:01:00  Crash  org.fossify.notes  pid 5 · thread main"), "the app's rows first");
	assert.ok(at(other.text) < at("12-17 19:56:14.955 10969 10969 I DebugCheck: start pid=10969 uid=10098"), "then the app's log");
	assert.ok(text.endsWith("\n"));
	const none = fullLogText({ rows: [], app: null, appLog: "", made });
	assert.ok(none.startsWith("wasmdroid log of this phone, made 2026-12-18 12:04:05"));
	assert.ok(none.includes("No crashes."));
	assert.equal(fullLogName(app, made), "wasmdroid-log-dev.debug.check-20261218-120405.txt");
	assert.equal(fullLogName(null, made), "wasmdroid-log-phone-20261218-120405.txt");
	assert.equal(fullLogName({ pkg: "/system/bin/x y", uid: 0, label: null }, made), "wasmdroid-log-_system_bin_x_y-20261218-120405.txt");
});

test("fullLogText: a log that could not be read says so, not that the app logged nothing", () => {
	const made = new Date(2026, 11, 18, 12, 4, 5);
	const app = { pkg: "dev.debug.check", uid: 10098, label: null };
	const unread = fullLogText({ rows: [], app, appLog: null, made });
	assert.ok(unread.includes("The recent log of dev.debug.check could not be read."), unread);
	assert.ok(!unread.includes("No lines."));
	assert.ok(fullLogText({ rows: [], app, appLog: "", made }).includes("No lines."), "read, and empty");
});

/** A threadtime line of the test app at `stamp` (MM-DD HH:MM:SS.mmm). */
const at = (stamp: string, msg: string) => `${stamp} 10969 10969 I DebugCheck: ${msg}`;

test("replayFilter: a restarted reader drops its replay up to the last line kept; the lines after it pass", () => {
	const kept = [at("12-17 19:56:14.382", "a"), at("12-17 19:56:14.382", "b"), at("12-17 19:56:14.390", "c")];
	let mark: LogMark | null = null;
	for (const l of kept) mark = markAfter(mark, l);
	const replay = (m: LogMark, ls: string[]) => ls.filter(replayFilter(m));
	const d = at("12-17 19:56:14.390", "d");
	assert.deepEqual(replay(mark!, [...kept, d]), [d], "the replay goes, the new line stays");
	// Logged before the mark's time but read after it (logd's order is not the clock's): new.
	const late = at("12-17 19:56:14.300", "late");
	assert.deepEqual(replay(mark!, [...kept, late]), [late]);
	// The mark left logd's buffers: a later line ends the replay; as old or older lines before it go.
	const y = at("12-17 19:56:14.391", "y"), z = at("12-17 19:56:14.100", "z");
	assert.deepEqual(replay(mark!, [at("12-17 19:56:14.390", "x"), at("12-17 19:56:13.000", "w"), y, z]), [y, z]);
	// The same line twice in a row: both copies are the replay, a third is new.
	const twice = markAfter(markAfter(null, kept[0]!), kept[0]!);
	assert.equal(twice.dup, 2);
	assert.deepEqual(replay(twice, [kept[0]!, kept[0]!, kept[0]!]), [kept[0]!]);
	assert.equal(markAfter(twice, kept[1]!).dup, 1);
	// A year's turn: 01-01 comes after 12-31.
	const ny = at("01-01 00:00:00.001", "new year");
	assert.deepEqual(replay(markAfter(null, at("12-31 23:59:59.999", "old")), [at("12-31 23:59:59.000", "older"), ny]), [ny]);
	assert.deepEqual(replay(markAfter(null, at("01-01 00:00:00.500", "new")), [at("12-31 23:59:59.999", "old")]), [], "and 12-31 before 01-01");
});
