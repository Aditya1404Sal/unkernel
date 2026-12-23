// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the agent's app tools (src/agent-apps.ts) on a fake machine, helper, install path and Debug session.
// Every package, link and log text is made up.
//
//   node --test web/test/agent-apps.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { ANSWER_MAX, CRASH_CHARS_CALL, EXEC_MS, LOG_LINES_CALL, URL_MAX, agentApps, checkUrl } from "../src/agent-apps.ts";
import type { AgentClock } from "../src/agent-clock.ts";
import { AgentError, type AgentCode } from "../src/agent-error.ts";
import type { UiApp, UiHelper } from "../src/agent-helper.ts";
import { apkInstall, launchActivity, type ApkRun } from "../src/android-apk.ts";
import type { DebugApi } from "../src/android-debug.ts";
import type { CrashRow } from "../src/android-ui.ts";
import { fakeClock } from "./fake-clock.ts";

const signal = new AbortController().signal;
const clock: AgentClock = {
	now: () => 0,
	sleep: (_ms, s) => new Promise<void>((_, reject) => s?.addEventListener("abort", () => reject(s.reason), { once: true })),
};
const out = (stdout: string, exitCode = 0, stderr = ""): ExecResult => ({ stdout, stderr, exitCode } as ExecResult);

function rig(o: { exec?: (args: string[]) => ExecResult; apps?: UiApp[]; log?: string[] | null; rows?: CrashRow[]; install?: () => Promise<ApkRun> } = {}) {
	const calls: string[][] = [];
	const vm = { exec: async (cmd: string, args: string[]) => (calls.push([cmd, ...args]), o.exec?.(args) ?? out("")) } as unknown as KernelHandle;
	const asked: boolean[] = [];
	const helper = { apps: async (user: boolean) => (asked.push(user), o.apps ?? []) } as unknown as UiHelper;
	const logCalls: Array<string | undefined> = [];
	const debug = {
		appLog: async (pkg?: string) => (logCalls.push(pkg), o.log === undefined ? [] : o.log),
		crashRows: () => o.rows ?? [],
	} as unknown as DebugApi;
	const apk = {
		installFile: o.install ?? (async () => ({}) as ApkRun),
		launchActivity: (v: KernelHandle, pkg: string) => launchActivity(v, pkg),
	};
	return { calls, asked, logCalls, apps: agentApps({ vm: () => vm, helper, apk, debug, clock }) };
}
const code = (c: AgentCode) => (e: unknown) => e instanceof AgentError && e.code === c;
const APP = (p: string, l: string, v = "1.0") => ({ package: p, label: l, version: v });
const LAUNCH_OK = (comp: string) => (a: string[]) =>
	a[0] === "package" ? out(`priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=false\n${comp}\n`) : out(`Starting: Intent { cmp=${comp} }\nStatus: ok\nLaunchState: COLD\nActivity: ${comp}\nTotalTime: 812\nWaitTime: 820\n`);

test("apps: hostile package names and urls run no command", async () => {
	const r = rig();
	for (const p of ["a;reboot", "-n", "a.b'", "a.b\n", "a b.c", "$(id).x"]) {
		await assert.rejects(r.apps.stop(p, signal), code("bad_target"), p);
		await assert.rejects(r.apps.launch({ package: p }, signal), code("bad_target"), p);
	}
	for (const u of ["javascript:1", "intent:#Intent;end", "file:///x", "content://x/y", "data:text/html,x", "https://a b", "https://a\nb", "x".repeat(URL_MAX + 1), "no scheme", ""]) {
		await assert.rejects(r.apps.openUrl(u, signal), code("bad_target"), JSON.stringify(u));
	}
	assert.deepEqual(r.calls, []);
	assert.equal(checkUrl("https://example.org/a"), "https://example.org/a");
	assert.equal(checkUrl("market://details?id=a.b"), "market://details?id=a.b");
});

test("apps: a url with & and quotes arrives as one argument", async () => {
	const r = rig();
	const url = `https://example.org/a?x=1&y="2"&z='3';ls`;
	assert.deepEqual(await r.apps.openUrl(url, signal), { opened: true });
	assert.deepEqual(r.calls, [["cmd", "activity", "start-activity", "-a", "android.intent.action.VIEW", "-d", url]]);
	assert.deepEqual(await rig().apps.stop("org.example.app", signal), { stopped: true });
	const s = rig();
	await s.apps.stop("org.example.app", signal);
	assert.deepEqual(s.calls, [["cmd", "activity", "force-stop", "org.example.app"]]);
});

test("apps: a link no app opens answers bad_target", async () => {
	const r = rig({ exec: () => out("Starting: Intent { act=android.intent.action.VIEW }\nWarning: Activity not started, unable to resolve Intent\n") });
	await assert.rejects(r.apps.openUrl("foo://x", signal), code("bad_target"));
});

test("apps: list and launch by label use the helper's apps answer", async () => {
	const apps = [APP("org.mozilla.fennec_fdroid", "Fennec"), APP("org.fossify.notes", "Notes", "1.2")];
	const r = rig({ apps, exec: LAUNCH_OK("org.mozilla.fennec_fdroid/.App") });
	assert.deepEqual(await r.apps.list(true, signal), { apps });
	assert.deepEqual(await r.apps.list(false, signal), { apps });
	assert.deepEqual(r.asked, [true, false]);
	assert.deepEqual(await r.apps.launch({ label: "fennec" }, signal), { package: "org.mozilla.fennec_fdroid", activity: "org.mozilla.fennec_fdroid/.App", ms: 812 });
	assert.equal(r.asked.at(-1), true, "the launcher's apps");
	await assert.rejects(r.apps.launch({ label: "Nothing" }, signal), code("not_found"));
});

test("apps: launch by label asks for the package when two apps share it", async () => {
	const r = rig({ apps: [APP("a.one", "Notes"), APP("b.two", "Notes")] });
	await assert.rejects(r.apps.launch({ label: "Notes" }, signal), (e: unknown) => e instanceof AgentError && e.code === "ambiguous" && JSON.stringify(e.data) === JSON.stringify({ matches: ["a.one", "b.two"] }));
	assert.deepEqual(r.calls, []);
});

test("apps: launch gives am start -W's activity and time", async () => {
	const r = rig({ exec: LAUNCH_OK("dev.debug.check/.Main") });
	assert.deepEqual(await r.apps.launch({ package: "dev.debug.check" }, signal), { package: "dev.debug.check", activity: "dev.debug.check/.Main", ms: 812 });
	assert.deepEqual(r.calls[0], ["cmd", "package", "resolve-activity", "--brief", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "dev.debug.check"]);
	assert.deepEqual(r.calls[1], ["cmd", "activity", "start-activity", "-W", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", "dev.debug.check/.Main"]);
	const none = rig({ exec: () => out("No activity found\n") });
	await assert.rejects(none.apps.launch({ package: "a.b" }, signal), code("not_found"));
});

const L = (stamp: string, msg: string) => `${stamp}  1000  1001 I Tag: ${msg}`;
const T = (s: number, msg: string) => L(`12-17 19:56:${String(s).padStart(2, "0")}.100`, msg);

test("apps: logs give the lines after the cursor, at most max, newest kept", async () => {
	const lines = ["--------- beginning of main", ...Array.from({ length: 10 }, (_, i) => T(i, `m${i}`))];
	const r = rig({ log: lines });
	const a = await r.apps.logs({ package: "dev.debug.check", max: 3 }, signal);
	assert.deepEqual(a.lines, [T(7, "m7"), T(8, "m8"), T(9, "m9")]);
	lines.push(T(9, "same ms"), T(10, "m10"));
	const b = await r.apps.logs({ package: "dev.debug.check", since: a.cursor }, signal);
	assert.deepEqual(b.lines, [T(9, "same ms"), T(10, "m10")]);
	const c = await r.apps.logs({ package: "dev.debug.check", since: b.cursor }, signal);
	assert.deepEqual(c.lines, []);
	assert.equal(c.cursor, b.cursor);
	assert.deepEqual((await r.apps.logs({ since: b.cursor, filter: "nothing" }, signal)).lines, []);
	assert.deepEqual((await r.apps.logs({ filter: "m10" }, signal)).lines, [T(10, "m10")]);
	await assert.rejects(r.apps.logs({ since: "later" }, signal), code("bad_target"));
	assert.equal((await r.apps.logs({}, signal)).lines.length, 12, "all of them, under the default");
	const many = Array.from({ length: 600 }, (_, i) => L(`12-17 19:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.100`, `m${i}`));
	const d = await rig({ log: many }).apps.logs({}, signal);
	assert.equal(LOG_LINES_CALL, 500);
	assert.deepEqual([d.lines.length, d.lines[0], d.lines.at(-1)], [500, many[100], many[599]], "the default is the newest 500 lines");
});

test("apps: logs without a package read the app under test; none known answers bad_target", async () => {
	const r = rig({ log: [T(1, "x")] });
	await r.apps.logs({}, signal);
	await r.apps.logs({ package: "a.b" }, signal);
	assert.deepEqual(r.logCalls, [undefined, "a.b"]);
	const none = rig({ log: null });
	await assert.rejects(none.apps.logs({}, signal), code("bad_target"));
	await assert.rejects(none.apps.logs({ package: "a;b" }, signal), code("bad_target"));
});

const row = (id: number, text: string, extra: Partial<CrashRow> = {}): CrashRow => ({ id, at: Date.UTC(2026, 11, 17, 19, 56, id % 60), pkg: "dev.debug.check", label: null, kind: "crash", head: `boom ${id}`, text, pid: 1, note: "", ...extra });

test("apps: crashes since a cursor, each text cut at 8000 characters", async () => {
	const rows = [row(1, "a"), row(2, "b".repeat(9000)), row(3, "c")];
	const r = rig({ rows });
	const a = r.apps.crashes();
	assert.deepEqual(a.rows.map((x) => x.head), ["boom 1", "boom 2", "boom 3"]);
	assert.equal(a.rows[1]!.text.length, CRASH_CHARS_CALL);
	assert.equal(a.rows[0]!.time, "2026-12-17T19:56:01.000Z");
	assert.deepEqual(Object.keys(a.rows[0]!), ["time", "package", "kind", "head", "text"]);
	assert.equal(a.cursor, "3");
	rows.push(row(4, "d"));
	const b = r.apps.crashes(a.cursor);
	assert.deepEqual(b.rows.map((x) => x.head), ["boom 4"]);
	assert.equal(b.cursor, "4");
	assert.deepEqual(r.apps.crashes("4"), { rows: [], cursor: "4" });
	assert.throws(() => r.apps.crashes("x"), code("bad_target"));
});

test("apps: a crashes answer over 192 KiB drops the oldest rows and says so", async () => {
	const rows = Array.from({ length: 60 }, (_, i) => row(i + 1, "x".repeat(8000)));
	const a = rig({ rows }).apps.crashes();
	assert.ok(JSON.stringify(a).length <= ANSWER_MAX);
	assert.ok(a.rows.length >= 20 && a.rows.length < 60);
	assert.equal(a.dropped, 60 - a.rows.length);
	assert.equal(a.rows.at(-1)!.head, "boom 60", "the newest stay");
	assert.equal(a.cursor, "60");
	const big = rig({ log: Array.from({ length: 500 }, (_, i) => T(i % 60, "y".repeat(1900))) });
	const l = await big.apps.logs({}, signal);
	assert.ok(JSON.stringify(l).length <= ANSWER_MAX);
	assert.ok(l.dropped! > 0 && l.lines.length + l.dropped! === 500);
});

test("apps: the 192 KiB cut counts UTF-8 bytes, not characters", async () => {
	const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
	// Each row is 8000 characters of 3 bytes: about 8 rows by bytes, 24 by characters.
	const a = rig({ rows: Array.from({ length: 30 }, (_, i) => row(i + 1, "\u65e5".repeat(8000))) }).apps.crashes();
	assert.ok(bytes(a) <= ANSWER_MAX, `${bytes(a)} bytes`);
	assert.ok(a.rows.length >= 6 && a.rows.length <= 8, `${a.rows.length} rows`);
	assert.equal(a.dropped, 30 - a.rows.length);
	const l = await rig({ log: Array.from({ length: 200 }, (_, i) => T(i % 60, "\u00e9".repeat(1900))) }).apps.logs({}, signal);
	assert.ok(bytes(l) <= ANSWER_MAX, `${bytes(l)} bytes`);
	assert.ok(l.lines.length <= 52 && l.lines.length + l.dropped! === 200, `${l.lines.length} lines`);
});

test("apps: a guest command that does not answer in EXEC_MS answers timeout, under the 55 s every tool answers in", async () => {
	assert.ok(EXEC_MS <= 50_000);
	const c = fakeClock();
	const vm = { exec: (_c: string, _a: string[], o: { signal: AbortSignal }) => new Promise((_, reject) => o.signal.addEventListener("abort", () => reject(o.signal.reason), { once: true })) } as unknown as KernelHandle;
	const apk = { installFile: async () => ({}) as ApkRun, launchActivity: (v: KernelHandle, pkg: string, o?: { signal?: AbortSignal }) => launchActivity(v, pkg, o) };
	const apps = agentApps({ vm: () => vm, helper: {} as UiHelper, apk, debug: {} as DebugApi, clock: c.clock });
	for (const start of [() => apps.stop("a.b", signal), () => apps.openUrl("https://example.org/", signal), () => apps.launch({ package: "a.b" }, signal)]) {
		let got: unknown = null;
		start().catch((e: unknown) => (got = e));
		await c.advance(EXEC_MS - 1);
		assert.equal(got, null);
		await c.advance(1);
		assert.ok(code("timeout")(got), String(got));
	}
});

test("apps: stop_app and open_url that exit non-zero answer bad_target", async () => {
	const r = rig({ exec: () => out("", 255, "made-up failure") });
	await assert.rejects(r.apps.stop("org.example.app", signal), code("bad_target"));
	await assert.rejects(r.apps.openUrl("https://example.org/", signal), code("bad_target"));
});

test("apps: a file the page refuses answers file_refused, and nothing reaches Android", async () => {
	const { apk, calls } = realApk(async () => out(""), () => {});
	const apps = agentApps({ vm: () => ({}) as KernelHandle, helper: {} as UiHelper, apk, debug: {} as DebugApi, clock });
	await assert.rejects(apps.install(new File([new Uint8Array(4096)], "x.apks"), signal), code("file_refused"));
	await assert.rejects(apps.install(new File([new Uint8Array(64)], "notes.txt"), signal), code("file_refused"));
	assert.deepEqual(calls, []);
});

/** A real install path on a fake page, for the busy, no-pause and pause checks; spawn is `cmd package install`'s. */
function realApk(exec: (args: string[]) => Promise<ExecResult>, onTake: () => void, spawn: (args: string[]) => Promise<unknown> = () => Promise.reject(new Error("no spawn"))) {
	(globalThis as { document?: unknown }).document ??= { addEventListener: () => {} };
	const input = { files: null as unknown, value: "", addEventListener: () => {} };
	const zone = { contains: () => false, classList: { toggle: () => {}, remove: () => {} } };
	const apk = apkInstall({ zone: zone as unknown as HTMLElement, setBusy: () => {}, input: input as unknown as HTMLInputElement, status: () => {}, log: () => {}, onTake });
	const calls: string[][] = [];
	apk.ready({
		exec: (c: string, a: string[]) => (calls.push([c, ...a]), exec(a)),
		spawn: (c: string, a: string[]) => (calls.push(["spawn", c, ...a]), spawn(a)),
	} as unknown as KernelHandle);
	return { apk, calls };
}
const apkFile = (name: string) => new File([new Uint8Array(4096)], name);

test("apps: a second install while one runs answers phone_busy", async () => {
	const { apk } = realApk(() => new Promise<ExecResult>(() => {}), () => {});
	const r = rig({ install: () => apk.installFile(apkFile("a.apk")) });
	const second = agentApps({ vm: () => ({}) as KernelHandle, helper: {} as UiHelper, apk, debug: {} as DebugApi, clock });
	void r.apps.install(apkFile("a.apk"), signal);
	await new Promise((x) => setTimeout(x, 10));
	await assert.rejects(second.install(apkFile("b.apk"), signal), code("phone_busy"));
});

test("apps: the agent's own install never pauses it", async () => {
	let taken = 0;
	const { apk, calls } = realApk(async () => out("", 1, "Failure calling service package"), () => void taken++);
	const apps = agentApps({ vm: () => ({}) as KernelHandle, helper: {} as UiHelper, apk, debug: {} as DebugApi, clock });
	await assert.rejects(apps.install(apkFile("a.apk"), signal), code("install_failed"));
	assert.equal(taken, 0);
	assert.ok(calls.length > 0, "the install ran");
});

test("apps: an install paused by the person never opens the app", async () => {
	const why = new AgentError("paused_by_person", "made-up pause");
	const ac = new AbortController();
	let lists = 0;
	const text = (t: string) => new ReadableStream<Uint8Array>({ start(c) { if (t) c.enqueue(new TextEncoder().encode(t)); c.close(); } });
	const { apk, calls } = realApk(async (a) => {
		if (a.join(" ") === "package list packages -f") return out(lists++ ? "package:/data/app/~~A1==/dev.debug.check-B2==/base.apk=dev.debug.check" : "");
		return LAUNCH_OK("dev.debug.check/.Main")(a);
	}, () => {}, async () => {
		// The person touches the phone once Android has the install command.
		ac.abort(why);
		return { stdin: new WritableStream(), stdout: text("Success\n"), stderr: text(""), ended: Promise.resolve({ type: "exit", code: 0 }), kill: () => {} };
	});
	const apps = agentApps({ vm: () => ({}) as KernelHandle, helper: {} as UiHelper, apk, debug: {} as DebugApi, clock });
	await assert.rejects(apps.install(apkFile("a.apk"), ac.signal), (e: unknown) => e === why);
	assert.ok(calls.some((c) => c[0] === "spawn" && c[3] === "install"), "the install ran");
	assert.equal(lists, 2, "Android installed it");
	assert.deepEqual(calls.filter((c) => c[2] === "resolve-activity" || c[2] === "start-activity"), [], "nothing opened");
	assert.equal(apk.runs.at(-1)!.result, "installed");
	assert.equal(apk.installing(), undefined, "the install ended");
	// A pause while the launcher activity is looked up: no start either.
	const late = new AbortController();
	lists = 0;
	const { apk: apk2, calls: calls2 } = realApk(async (a) => {
		if (a.join(" ") === "package list packages -f") return out(lists++ ? "package:/data/app/~~A1==/dev.debug.check-B2==/base.apk=dev.debug.check" : "");
		if (a[1] === "resolve-activity") late.abort(why);
		return LAUNCH_OK("dev.debug.check/.Main")(a);
	}, () => {}, async () => ({ stdin: new WritableStream(), stdout: text("Success\n"), stderr: text(""), ended: Promise.resolve({ type: "exit", code: 0 }), kill: () => {} }));
	const apps2 = agentApps({ vm: () => ({}) as KernelHandle, helper: {} as UiHelper, apk: apk2, debug: {} as DebugApi, clock });
	await assert.rejects(apps2.install(apkFile("a.apk"), late.signal), (e: unknown) => e === why);
	assert.equal(calls2.filter((c) => c[2] === "resolve-activity").length, 1);
	assert.equal(calls2.filter((c) => c[2] === "start-activity").length, 0, "nothing opened");
	assert.equal(apk2.runs.at(-1)!.result, "installed");
});

test("apps: an install answers the package, its label and version from the helper", async () => {
	const r = rig({ apps: [APP("dev.debug.check", "Debug check", "2.0")], install: async () => ({ result: "opened", pkg: "dev.debug.check" }) as ApkRun });
	assert.deepEqual(await r.apps.install(apkFile("a.apk"), signal), { package: "dev.debug.check", label: "Debug check", version: "2.0" });
	const f = rig({ install: async () => ({ result: "failed", message: "failed after 3.1 s: the app needs a newer Android" }) as ApkRun });
	await assert.rejects(f.apps.install(apkFile("a.apk"), signal), (e: unknown) => e instanceof AgentError && e.code === "install_failed" && e.message === "the app needs a newer Android");
	// The label is a courtesy: a package the helper does not list, or a helper that fails, gives the package as its label.
	const opened = async () => ({ result: "opened", pkg: "dev.debug.check" }) as ApkRun;
	assert.deepEqual(await rig({ apps: [APP("other.app", "Other")], install: opened }).apps.install(apkFile("a.apk"), signal), { package: "dev.debug.check", label: "dev.debug.check", version: "" });
	const broken = { apps: async () => { throw new Error("made-up helper failure"); } } as unknown as UiHelper;
	const noHelper = agentApps({ vm: () => ({}) as KernelHandle, helper: broken, apk: { installFile: opened, launchActivity }, debug: {} as DebugApi, clock });
	assert.deepEqual(await noHelper.install(apkFile("a.apk"), signal), { package: "dev.debug.check", label: "dev.debug.check", version: "" });
});
