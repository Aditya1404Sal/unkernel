// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for Download status (src/android-status.ts) without a DOM or a kernel: the file's text, the phone part's one
// read within its limit, the keys it keeps, the file's name, and the click's one STATUS_SH and one recentLog. Also, from the
// sources as text: how android.ts and the panel wire it.
//
//   node --test web/test/android-status.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import { adbPortOf } from "../src/adb-wire.ts";
import { LINE_CHARS } from "../src/android-logcat.ts";
import { DEVICE_UNREAD, STATUS_KEYS, STATUS_MS, STATUS_NOTE, parsePhoneStatus, readPhoneStatus, statusDownload, statusName, statusSh, statusText, type StatusInput } from "../src/android-status.ts";
import { AGENT_NONE, PHONE_DEBUG_NONE, type AdbUi, type AgentUi, type AppRef, type CrashRow, type DeviceUi, type PhoneDebug } from "../src/android-ui.ts";
import { androidUi, lanShown, setNet, uiLan, uiPhoneDebug } from "../src/android-ui.ts";
import { lanAddress } from "../src/phone-locks.ts";
import { RES } from "../src/wasmdroid-visit.ts";
import { reportText, type ReportFacts } from "../src/wasmdroid-report.ts";
import { NET_NOTES, STATUS_TIP } from "../src/wasmdroid-text.ts";

const web = new URL("../", import.meta.url).pathname;
const MADE = new Date(2026, 11, 20, 9, 8, 7);
const FACTS: ReportFacts = { what: "x", page: "https://wasmdroid.dev/", secure: true, isolated: true, headers: "coop same-origin, coep require-corp", kernel: "#abc", ua: "Chrome/1", cores: 8, screen: "1200x800@2", cpus: 4, time: "2026-12-20T09:08:07.000Z" };
const APP: AppRef = { pkg: "dev.debug.check", uid: 10123, label: "Debug check" };
const ROW: CrashRow = { id: 1, at: MADE.getTime() - 5000, pkg: APP.pkg, label: APP.label, kind: "crash", head: "FATAL", text: "FATAL EXCEPTION: main", pid: 42, note: "" };
const ADB: AdbUi = { allow: true, relay: "running", link: "connected", port: null, note: null };
const DEVICE: DeviceUi = { screen: { preset: "this" }, lang: "en-US", tz: "auto", loc: { kind: "off" }, net: "fast", read: true, note: null };
const OUT = STATUS_KEYS.map((k, i) => `${k}: v${i}`).join("\n") + "\n";

const input = (o: Partial<StatusInput> = {}): StatusInput => ({
	made: MADE, page: FACTS, phone: [["android", "17"], ["sdk", "37"]], n: 0, device: DEVICE, adb: ADB, app: APP, rows: [ROW], appLog: "01-01 app line\n", lan: null, zone: "Europe/Helsinki", own: RES["1440"], ...o,
});
const sectionOf = (text: string, name: string) => text.split("\n\n").find((s) => s.startsWith(`[${name}]\n`)) ?? "";

/** A fake machine recording every exec's script; `answer` is the guest's reply. */
function fakeVm(answer: (sh: string) => Promise<{ stdout: string; exitCode: number | null }> | { stdout: string; exitCode: number | null } = () => ({ stdout: OUT, exitCode: 0 })) {
	const calls: string[] = [];
	const vm = {
		async exec(_cmd: string, args: string[]) {
			calls.push(args[1]!);
			const r = await answer(args[1]!);
			return { stdout: r.stdout, stderr: "", exitCode: r.exitCode, signal: null };
		},
	} as unknown as KernelHandle;
	return { vm, calls };
}

test("statusText: the header, then page, phone, device, adb and app sections in order, then the full log", () => {
	const t = statusText(input());
	const lines = t.split("\n");
	assert.equal(lines[0], "wasmdroid status, made " + MADE.toISOString());
	assert.equal(lines[1], "The page adds no IDs, keys or internet addresses. The crashes and the app's log below are as the phone wrote them: read them before you share this file.");
	assert.equal(lines[1], STATUS_NOTE);
	assert.equal(STATUS_TIP, "The phone's setup, this browser, your app's crashes and its recent log, in one .txt file. The page adds no IDs, keys or internet addresses; the crashes and the log are as the phone wrote them.");
	const at = ["[page]", "[phone]", "[device]", "[adb]", "[agent]", "[app]", "wasmdroid log of dev.debug.check"].map((h) => t.indexOf(h));
	assert.ok(at.every((x) => x > 0), String(at));
	assert.deepEqual([...at].sort((a, b) => a - b), at);
	assert.match(sectionOf(t, "phone"), /^\[phone\]\nandroid: 17\nsdk: 37$/);
	assert.match(sectionOf(t, "app"), /^\[app\]\npackage: dev\.debug\.check\nlabel: Debug check$/);
	assert.ok(t.includes("FATAL EXCEPTION: main") && t.includes("app line"));
	assert.ok(t.endsWith("\n"));
});

test("statusText: [agent] says link on|off, ai none|connected|driving and internet own|ai program|none, and nothing else", () => {
	const ui = (o: Partial<AgentUi>): AgentUi => ({ ...AGENT_NONE, ...o });
	const link = (on: boolean, extra: Partial<NonNullable<AgentUi["link"]>> = {}): NonNullable<AgentUi["link"]> =>
		({ on, state: on ? "connected" : "off", shown: null, words: null, who: null, path: null, ...extra });
	const agentOf = (a?: AgentUi) => sectionOf(statusText(input(a ? { agent: a } : {})), "agent");
	assert.equal(agentOf(), "[agent]\nlink: off\nai: none\ninternet: none", "no AI state at all");
	assert.equal(agentOf(ui({ link: link(true), state: "off", net: "own" })), "[agent]\nlink: on\nai: none\ninternet: own");
	assert.equal(agentOf(ui({ link: link(true), state: "accepted", net: "program" })), "[agent]\nlink: on\nai: connected\ninternet: ai program");
	for (const state of ["paused", "asking", "person", "saving"] as const) assert.match(agentOf(ui({ state })), /ai: connected/, state);
	assert.match(agentOf(ui({ link: link(true), state: "driving", net: "program" })), /ai: driving/);
	assert.match(agentOf(ui({ state: "stopped" })), /ai: none/);
	assert.match(agentOf(ui({ by: "person", state: "stopped", link: link(true) })), /ai: none/, "a person's Stop lets the AI go");
	// A phone the AI opened keeps its link after Stop: its AI is still connected (Let the AI go on).
	assert.match(agentOf(ui({ by: "agent", state: "stopped", link: link(true) })), /ai: connected/);
	assert.match(agentOf(ui({ by: "agent", state: "stopped", link: link(false) })), /ai: none/);
	assert.match(agentOf(ui({ link: link(false) })), /link: off/);
	// Whatever the AI's name, a step, a reason, a note or the link hold, none of it reaches the file.
	const leak = "https://wasmdroid.dev/ai#ai=SECRET123 maple river 10.0.2.15 token-zzz";
	const t = agentOf(ui({
		by: "agent", state: "driving", net: "program", step: leak, note: leak, ask: { kind: "payment", reason: leak },
		steps: [{ id: 1, at: 0, text: leak, by: "ai" }],
		link: link(true, { shown: leak, words: ["maple", "river"], who: leak, path: "direct" }),
	}));
	assert.equal(t, "[agent]\nlink: on\nai: driving\ninternet: ai program");
	assert.ok(!/SECRET|maple|river|token/.test(t));
});

test("statusDownload: the file's [agent] section is the tab's phone's AI state", async () => {
	const { vm } = fakeVm();
	let saved: Blob | null = null;
	const s = statusDownload({
		phone: () => 0, vm: () => vm, facts: async () => FACTS, state: () => ({ ...PHONE_DEBUG_NONE, device: DEVICE }), device: async () => {}, res: () => "1440",
		recentLog: async () => null, lan: () => null, now: () => MADE, save: (b) => void (saved = b),
		agent: () => ({ ...AGENT_NONE, state: "driving", net: "program", link: { on: true, state: "connected", shown: null, words: null, who: "x", path: null } }),
	});
	await s.download();
	assert.match(await saved!.text(), /\[agent\]\nlink: on\nai: driving\ninternet: ai program\n/);
});

test("status: names the variant and memory", async () => {
	const dev = (o: Partial<StatusInput>) => sectionOf(statusText(input(o)), "device");
	assert.match(dev({ kind: { variant: "lite", memoryMiB: 1536 } }), /^\[device\]\nkind: lite\nmemory: 1536 MiB\nscreen: /);
	assert.match(dev({ kind: { variant: "full", memoryMiB: 2048 } }), /^\[device\]\nkind: full\nmemory: 2048 MiB\nscreen: /);
	assert.match(dev({ kind: { variant: "lite", memoryMiB: 1536 }, device: { ...DEVICE, read: false } }), new RegExp(`^\\[device\\]\\nkind: lite\\nmemory: 1536 MiB\\n${DEVICE_UNREAD.replace(".", "\\.")}\\n`));
	// No running phone: neither line.
	assert.doesNotMatch(dev({}), /kind:|memory:/);
	assert.doesNotMatch(dev({ kind: null }), /kind:|memory:/);
	// The download's file takes them from the running phone.
	const { vm } = fakeVm();
	let saved: Blob | null = null;
	await statusDownload({
		phone: () => 0, vm: () => vm, facts: async () => FACTS, state: () => ({ ...PHONE_DEBUG_NONE, device: DEVICE }), device: async () => {}, res: () => "480",
		recentLog: async () => null, lan: () => null, now: () => MADE, save: (b) => void (saved = b), kind: () => ({ variant: "lite", memoryMiB: 1536 }),
	}).download();
	assert.match(await saved!.text(), /\n\[device\]\nkind: lite\nmemory: 1536 MiB\nscreen: This phone \(default\), 480 × 854 px · 213 dpi\n/);
});

test("statusText: the page section is reportText's lines for the same facts", () => {
	const t = statusText(input());
	assert.equal(sectionOf(t, "page"), `[page]\n${reportText({ ...FACTS, what: "status" })}`);
	assert.match(sectionOf(t, "page"), /\nwhat: status\n/);
});

test("statusText: the phone section says why when the phone gave no answer, and none of it when there is no app", () => {
	const t = statusText(input({ phone: { error: "no answer within 10 s" }, app: null, rows: [], appLog: "" }));
	assert.equal(sectionOf(t, "phone"), "[phone]\nerror: no answer within 10 s");
	assert.equal(sectionOf(t, "app"), "[app]\nnone");
});

test("statusText: the device section uses the panel's words (a preset, Custom, a language, auto with the page's zone, a city, Custom location, 4G with its note)", () => {
	const dev = (o: Partial<DeviceUi>) => sectionOf(statusText(input({ device: { ...DEVICE, ...o } })), "device");
	const base = dev({});
	assert.match(base, /\nscreen: This phone \(default\), 1440 × 2560 px · 640 dpi\n/);
	assert.match(base, /\nlanguage: English \(United States\)\n/);
	assert.match(base, /\ntime zone: Same as this computer \(Europe\/Helsinki\)\n/);
	assert.match(base, /\nlocation: Off\n/);
	assert.match(base, /\nnetwork: Fast, As fast as the relay\n/);
	assert.match(base, /\nlan: none$/);
	assert.match(dev({ screen: { preset: "small" } }), /\nscreen: Small phone, 720 × 1280 px · 320 dpi\n/);
	assert.match(dev({ screen: { preset: "custom", w: 800, h: 1200, dpi: 300 } }), /\nscreen: Custom, 800 × 1200 px · 300 dpi\n/);
	assert.match(dev({ lang: "de-DE" }), /\nlanguage: Deutsch \(Deutschland\)\n/);
	assert.match(dev({ tz: "Asia/Tokyo" }), /\ntime zone: Tokyo, Japan \(UTC\+9\)\n/);
	assert.match(dev({ loc: { kind: "city", city: "Helsinki, Finland" } }), /\nlocation: Helsinki, Finland\n/);
	assert.match(dev({ loc: { kind: "custom", lat: 12.5, lon: -3.25 } }), /\nlocation: Custom 12\.5, -3\.25\n/);
	assert.match(dev({ net: "4g" }), new RegExp(`\\nnetwork: 4G, ${NET_NOTES["4g"]}\\n`));
});

test("statusText: phone 1's file says lan: 10.0.2.16 in [device] and port: 15557 in [adb]", () => {
	const t = statusText(input({ n: 1, lan: lanAddress(1) }));
	assert.match(sectionOf(t, "device"), /\nlan: 10\.0\.2\.16$/);
	assert.match(sectionOf(t, "adb"), /\nport: 15557$/);
	assert.equal(adbPortOf(1), 15557);
	assert.match(sectionOf(statusText(input({ n: 1, adb: { ...ADB, port: 15600 } })), "adb"), /\nport: 15600$/);
	assert.match(sectionOf(statusText(input()), "adb"), /^\[adb\]\nallow: on\nrelay: running\nlink: connected\nport: 15555$/);
});

test("statusText: the tab's phone id and every kwdisk: name are kept out of the page facts and the app log", () => {
	const id = "0123456789abcdef";
	const store = `kwdisk:android-17-${id}`;
	const t = statusText(input({
		phoneId: id,
		page: { ...FACTS, what: `restore failed on ${store}`, headers: `unknown (${store})`, set: `/lineage/${id}/set.json`, gpu: { renderer: "x", error: `disk ${store} missing` } },
		phone: [["build", `${store} test-keys`]],
		appLog: `01-01 W X: opened ${store} and ${id}\n`,
		rows: [{ ...ROW, text: `at ${store}` }],
	}));
	assert.ok(!t.includes("kwdisk:") && !t.includes(id), "neither the store name nor the id");
	assert.ok(t.includes("the phone's own store"));
	assert.ok(!t.includes("the phone's own store phone"), "a store with the id in it is replaced once");
	assert.ok(statusText(input({ page: { ...FACTS, kernel: "#" + "a".repeat(64) } })).includes("a".repeat(64)), "a longer hash stays");
});

test("statusText: a native crash keeps its backtrace and register lines exactly", () => {
	const pc = "      #00 pc 000000000008a0bc  /apex/com.android.runtime/lib64/bionic/libc.so (kill+8)";
	const regs = "    x0  0000000000000000  x1  0000000000002b31  x2  000000000000000b  x3  0000007fc4ad1e20";
	const t = statusText(input({ phoneId: "0123456789abcdef", rows: [{ ...ROW, kind: "native", text: `${pc}\n${regs}` }] }));
	assert.ok(t.includes(pc) && t.includes(regs));
});

test("status: a phone that gives no answer within STATUS_MS still saves a file whose phone section says why", async () => {
	const { vm } = fakeVm(() => new Promise(() => {}));
	const saved: { text: string; name: string }[] = [];
	const s = statusDownload({
		phone: () => 0, vm: () => vm, facts: async () => FACTS, state: () => ({ ...PHONE_DEBUG_NONE, device: DEVICE }), recentLog: async () => "", device: async () => {}, res: () => "1440", lan: () => null, ms: 20,
		save: async (blob, name) => void saved.push({ text: await blob.text(), name }), now: () => MADE,
	});
	await s.download();
	await new Promise((r) => setImmediate(r));
	assert.equal(saved.length, 1);
	assert.match(saved[0]!.text, /\[phone\]\nerror: no answer within/);
	assert.equal(STATUS_MS, 10_000);
});

test("readPhoneStatus: one STATUS_SH exec within the limit; no answer gives { error }", async () => {
	const ok = fakeVm();
	const r = await readPhoneStatus(ok.vm);
	assert.ok(Array.isArray(r) && r.length === STATUS_KEYS.length);
	assert.deepEqual(ok.calls, [statusSh(null)]);
	const withApp = fakeVm();
	await readPhoneStatus(withApp.vm, { pkg: "dev.debug.check" });
	assert.deepEqual(withApp.calls, [statusSh("dev.debug.check")]);
	const late = fakeVm(() => new Promise(() => {}));
	const t0 = Date.now();
	const e = await readPhoneStatus(late.vm, { ms: 30 });
	assert.ok(Date.now() - t0 < 2000);
	assert.ok(!Array.isArray(e) && /no answer within/.test(e.error));
	const bad = fakeVm(() => ({ stdout: "", exitCode: 127 }));
	assert.ok("error" in (await readPhoneStatus(bad.vm)));
	const gone = { exec: async () => { throw new Error("machine ended"); } } as unknown as KernelHandle;
	const g = await readPhoneStatus(gone);
	assert.ok("error" in g && /machine ended/.test(g.error));
});

test("parsePhoneStatus: keys off STATUS_KEYS are dropped (ro.serialno, android_id, an inet6 line, adb_keys), and a value is cut to LINE_CHARS", () => {
	const out = ["ro.serialno: ABC123", "sdk: 37", "android_id: 9f8e7d6c5b4a3210", "inet6: fe80::1", "adb_keys: QAAAA", "android: 17", `build: ${"x".repeat(LINE_CHARS + 50)}`, "not a line", "sdk: 99"].join("\n");
	const p = parsePhoneStatus(out);
	assert.deepEqual(p.map(([k]) => k), ["android", "sdk", "build"]);
	assert.equal(p[1]![1], "37");
	assert.equal(p[2]![1].length, LINE_CHARS);
	assert.ok(!JSON.stringify(p).includes("ABC123"));
});

test("STATUS_SH: reads no ID or address (no serialno, android_id, boot_id, settings get secure, ip addr, ifconfig, adb_keys, /sys/class/net)", () => {
	const sh = statusSh("x");
	for (const bad of ["serialno", "android_id", "boot_id", "settings get secure", "ip addr", "ifconfig", "adb_keys", "/sys/class/net", "inet"]) assert.ok(!sh.includes(bad), bad);
	for (const k of STATUS_KEYS) assert.ok(sh.includes(`'%s: %s\\n' ${k} `), k);
	assert.ok(sh.startsWith("APP='x'\n"));
	const none = statusSh(null);
	assert.ok(!none.includes("APP") && !/app_(version|code|target)/.test(none));
	assert.ok(statusSh("a;b").indexOf("a;b") < 0, "a package with shell characters is not put in the script");
});

test("statusName: the phone's name with spaces as dashes when given, the app's package, else \"phone\", and the local date and time", () => {
	assert.equal(statusName(APP, MADE), "wasmdroid-status-dev.debug.check-20261220-090807.txt");
	assert.equal(statusName(null, MADE), "wasmdroid-status-phone-20261220-090807.txt");
	assert.equal(statusName(APP, MADE, "hallowing woods 23"), "wasmdroid-status-hallowing-woods-23-dev.debug.check-20261220-090807.txt");
	assert.equal(statusName(null, MADE, null), "wasmdroid-status-phone-20261220-090807.txt");
});

/** A session over a fake machine: what was saved, and how often each read ran. */
function session(o: { state?: PhoneDebug; answer?: Parameters<typeof fakeVm>[0]; name?: string | null; n?: number; lan?: string | null; device?: () => Promise<void>; log?: () => Promise<string | null> } = {}) {
	const { vm, calls } = fakeVm(o.answer);
	const saved: { blob: Blob; name: string }[] = [];
	let logs = 0;
	const s = statusDownload({
		phone: () => o.n ?? 0, vm: () => vm, facts: async () => FACTS, now: () => MADE, lan: () => o.lan ?? null, name: () => o.name ?? null,
		state: () => o.state ?? { ...PHONE_DEBUG_NONE, app: APP, crashes: [ROW], adb: ADB, device: DEVICE }, device: o.device ?? (async () => {}), res: () => "1440",
		recentLog: o.log ?? (async () => (logs++, "01-01 app line\n")), save: (blob, name) => void saved.push({ blob, name }),
	});
	return { s, saved, calls, logs: () => logs };
}

test("status: one click runs STATUS_SH once and recentLog once, and saves one .txt named by statusName", async () => {
	const x = session({ n: 1, lan: lanAddress(1), name: "hallowing woods 23" });
	await x.s.download();
	assert.deepEqual(x.calls, [statusSh(APP.pkg)]);
	assert.equal(x.logs(), 1);
	assert.equal(x.saved.length, 1);
	assert.equal(x.saved[0]!.name, statusName(APP, MADE, "hallowing woods 23"));
	assert.equal(x.saved[0]!.blob.type, "text/plain");
	const text = await x.saved[0]!.blob.text();
	assert.match(text, /\nlan: 10\.0\.2\.16\n/);
	assert.match(text, /\nport: 15557\n/);
	assert.match(text, /\nandroid: v0\n/);
});

test("status: with no app under test the phone is read without app keys", async () => {
	const x = session({ state: { ...PHONE_DEBUG_NONE } });
	await x.s.download();
	assert.deepEqual(x.calls, [statusSh(null)]);
	assert.equal(x.saved[0]!.name, statusName(null, MADE));
});

test("status: with the phone's own values unread, the device read runs once before the text; a read that fails gives one line", async () => {
	let read = false, reads = 0;
	const state = (): PhoneDebug => ({ ...PHONE_DEBUG_NONE, app: APP, adb: ADB, device: { ...DEVICE, read, lang: read ? "de-DE" : "en-US" } });
	const saved: string[] = [];
	const s = statusDownload({
		phone: () => 0, vm: () => fakeVm().vm, facts: async () => FACTS, now: () => MADE, lan: () => null, res: () => "1440", state,
		device: async () => void (reads++, (read = true)), recentLog: async () => "", save: async (b) => void saved.push(await b.text()),
	});
	await s.download();
	await new Promise((r) => setImmediate(r));
	assert.equal(reads, 1);
	assert.match(saved[0]!, /\nlanguage: Deutsch \(Deutschland\)\n/);
	const bad: string[] = [];
	const f = statusDownload({
		phone: () => 0, vm: () => fakeVm().vm, facts: async () => FACTS, now: () => MADE, lan: () => null, res: () => "1440",
		state: () => ({ ...PHONE_DEBUG_NONE, device: { ...DEVICE, read: false } }), device: async () => { throw new Error("no"); }, recentLog: async () => "",
		save: async (b) => void bad.push(await b.text()),
	});
	await f.download();
	await new Promise((r) => setImmediate(r));
	const dev = sectionOf(bad[0]!, "device");
	assert.ok(dev.includes(DEVICE_UNREAD) && !dev.includes("language:") && dev.includes("lan: none"), dev);
});

test("status: the app's log and the phone's read start side by side, and settled() waits for the file", async () => {
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	let logStarted = false;
	const x = session({ log: async () => (logStarted = true, await gate, "l"), answer: async () => (await gate, { stdout: OUT, exitCode: 0 }) });
	const idle = x.s.settled();
	const run = x.s.download();
	await new Promise((r) => setImmediate(r));
	assert.ok(logStarted && x.calls.length === 1, "both started before either ended");
	let settled = false;
	void x.s.settled().then(() => (settled = true));
	await new Promise((r) => setImmediate(r));
	assert.equal(settled, false);
	release();
	await run;
	await x.s.settled();
	assert.equal(x.saved.length, 1);
	await idle;
});

test("status: a second click while one is being made starts nothing", async () => {
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	const x = session({ answer: async () => (await gate, { stdout: OUT, exitCode: 0 }) });
	const a = x.s.download();
	const b = x.s.download();
	await new Promise((r) => setImmediate(r));
	release();
	await Promise.all([a, b]);
	assert.equal(x.calls.length, 1);
	assert.equal(x.logs(), 1);
	assert.equal(x.saved.length, 1);
	await x.s.download();
	assert.equal(x.saved.length, 2, "once the first is done a click works again");
});

test("wiring: the page makes the session with the tab's phone getter, reportFacts and downloadBlob; the panel's link is disabled while busy or off", () => {
	const src = readFileSync(`${web}src/android.ts`, "utf8");
	assert.match(src, /statusDownload\(\{ phone: \(\) => androidUi\.get\(\)\.debug\.phone,\s/);
	assert.match(src, /facts: async \(\) => reportFacts\("status", await seenHeaders\(\)\)/);
	assert.match(src, /recentLog: \(\) => debug\.recentLog\(\)/);
	assert.match(src, /setStatusApi\(/);
	const panel = readFileSync(`${web}src/components/android/DebugPanel.tsx`, "utf8");
	assert.match(panel, /<div className="b-panel-foot dbg-foot">\n\t+<button type="button" className="b-btn small dbg-statusfile"/);
	assert.ok(panel.indexOf("dbg-statusfile") < panel.indexOf('id="android-details"'), "in the foot, before Details");
	assert.match(panel, /disabled=\{busy \|\| off\}/);
	assert.match(panel, /useAndroidUi\(\(s\) => debugOff\(s\) \|\| s\.saving\)/);
	assert.equal([...src.matchAll(/statusSession\.settled\(\)/g)].length, 2);
	assert.match(readFileSync(`${web}src/android-debug.ts`, "utf8"), /recentLog\(\): Promise</);
});

test("status: the file's lan line follows the Device tab's rule (lanShown): the address while the relay is down, none while Offline", async (t) => {
	const phone = androidUi.get().debug.phone;
	t.after(() => {
		uiLan(null);
		setNet(null);
		uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: "fast" } }));
	});
	const text = async () => {
		const x = session({ n: 1, lan: lanShown(androidUi.get()) });
		await x.s.download();
		return sectionOf(await x.saved[0]!.blob.text(), "device");
	};
	uiLan(lanAddress(1));
	setNet("off");
	assert.match(await text(), /\nlan: 10\.0\.2\.16$/);
	uiPhoneDebug(phone, (d) => ({ device: { ...d.device, net: "offline" } }));
	assert.match(await text(), /\nlan: none$/);
});
