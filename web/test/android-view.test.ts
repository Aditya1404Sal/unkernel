// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's view functions (src/android-view.ts): what the top bar shows for the status lines
// android.ts writes (stageView: the boot ring and its text, or a state pill: pillView), the toast an event gives
// (toastFor), the Details text (statusLines), from the values android.ts and android-apk.ts write; and the running
// panel's state line (stateLine, uptimeText) from the store's fields.
//
//   node --test web/test/android-view.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { netOfLog, pillView, stageView, stateLine, statusLines, toastFor, uptimeText } from "../src/android-view.ts";

const BOOTING = "booting: 4 CPUs, 2048 MiB, a fresh data disk (kwdisk:android-gpu1)";
const BOOTED = "booting, running (4 CPUs, shared) at 40.2 s";
const RESTORED = "restored, running (8 CPUs, shared) at 3.4 s";

test("stageView: a boot or a restore under way is busy, with its time; the ring turns (p -1)", () => {
	assert.deepEqual(stageView({ stage: BOOTING }, 34), { busy: true, phase: "Starting", text: "Starting · 34 s", p: -1 });
	assert.deepEqual(stageView({ stage: "restoring: 8 CPUs, 6144 MiB, snapshot 171.0 MiB, data 96.0 MiB" }, 3), { busy: true, phase: "Restoring", text: "Restoring · 3 s", p: -1 });
	assert.deepEqual(stageView({ stage: "restoring, second try: 8 CPUs, 6144 MiB, snapshot 171.0 MiB, data 96.0 MiB" }, 9), { busy: true, phase: "Restoring", text: "Restoring · 9 s", p: -1 });
	assert.deepEqual(stageView({ stage: BOOTED }, 41), { busy: true, phase: "Starting", text: "Starting · 41 s", p: -1 }, "a boot runs until its home screen");
	assert.deepEqual(stageView({ stage: "compile (1.2 s)" }, 1), { busy: true, phase: "Starting", text: "Starting · 1 s", p: -1 }, "the SDK's progress");
	assert.deepEqual(stageView({ stage: "starting" }, 0), { busy: true, phase: "Starting", text: "Starting · 0 s", p: -1 }, "android.ts's first stage");
	assert.deepEqual(stageView({}, 0), { busy: true, phase: "Starting", text: "Starting · 0 s", p: -1 });
	assert.deepEqual(stageView({ stage: BOOTING }, 34.9), { busy: true, phase: "Starting", text: "Starting · 34 s", p: -1 }, "whole seconds");
});

test("stageView: a restore's other stages (the manifest's fetch, the SDK's start-up, a second try) are Restoring; after a fallback the fresh boot is Starting", () => {
	const restoring = (s: number) => ({ busy: true, phase: "Restoring", text: `Restoring · ${s} s`, p: -1 });
	assert.deepEqual(stageView({ stage: "starting", snapshot: "fetching the manifest /lineage/set.json (0.1 s)" }, 0), restoring(0), "before the restore's stage");
	assert.deepEqual(stageView({ stage: "compile (1.9 s)", snapshot: "1732.0 MiB downloaded, 6144.0 MiB decoded: 6144 MiB, 4 CPUs (1.8 s)" }, 1.9), restoring(1), "the SDK's start-up");
	assert.deepEqual(stageView({ stage: "start (3.4 s)", snapshot: "not restored: a download failed; trying the restore once more: downloading (2.0 s)" }, 3.4), restoring(3), "a second try");
	const instead = "not restored: the snapshot's kernel is not this page's; booting LineageOS fresh instead (the status line home screen shows when it is up)";
	assert.deepEqual(stageView({ stage: "compile (1.2 s)", snapshot: instead }, 1.2), { busy: true, phase: "Starting", text: "Starting · 1 s", p: -1 }, "the fresh boot instead");
	assert.deepEqual(stageView({ stage: BOOTED, snapshot: instead }, 41), { busy: true, phase: "Starting", text: "Starting · 41 s", p: -1 });
	assert.deepEqual(stageView({ stage: RESTORED, snapshot: "restored at 3.4 s (saved on ANGLE); the page draws the GPU's scanout; waking it" }, 4), { busy: false, phase: "Running", text: "Running", p: 1 });
});

test("stageView: running once a boot's home screen shows, or at once once a restore runs (its snapshot is at the home screen)", () => {
	assert.deepEqual(stageView({ stage: BOOTED, "home screen": "52.3 s" }, 60), { busy: false, phase: "Running", text: "Running", p: 1 });
	assert.deepEqual(stageView({ stage: RESTORED }, 4), { busy: false, phase: "Running", text: "Running", p: 1 }, "no home screen line after a restore");
});

test("stageView: a page that could not start or a failure is Not started; a kernel panic or an exit is Stopped", () => {
	const off = (text: string) => ({ busy: false, phase: text, text, p: 1 });
	assert.deepEqual(stageView({ stage: "failed: x" }, 5), off("Not started"));
	assert.deepEqual(stageView({ stage: "not started: this browser gives the page no WebGL2 (the card in the phone's place says more)" }, 1), off("Not started"));
	assert.deepEqual(stageView({ stage: "kernel panic (see the log)" }, 30), off("Stopped"));
	assert.deepEqual(stageView({ stage: "kernel panic (see the log)", "home screen": "52.3 s" }, 3600), off("Stopped"), "after an hour of running");
	assert.deepEqual(stageView({ stage: "exited: halt (code 0)" }, 90), off("Stopped"));
	assert.deepEqual(stageView({ stage: "exited: stopped from the page (code 0)", "home screen": "52.3 s" }, 90), off("Stopped"), "an exit after the home screen");
});

test("pillView: Running with the CPU count (ok), a per-CPU memory failure (warn), Not started (err), Stopped (off)", () => {
	assert.deepEqual(pillView({ stage: BOOTED, "home screen": "52.3 s" }, 4), { tone: "ok", text: "Running · 4 CPUs" });
	assert.deepEqual(pillView({ stage: RESTORED }, 8), { tone: "ok", text: "Running · 8 CPUs" });
	assert.deepEqual(pillView({ stage: RESTORED }, undefined), { tone: "ok", text: "Running" }, "no count known");
	assert.deepEqual(pillView({ stage: BOOTED, "home screen": "57.0 s", kernel: "this boot ran out of the kernel's per-CPU memory; reload the page" }, 8),
		{ tone: "warn", text: "Running · 8 CPUs", title: "Android ran out of per-CPU memory, so some of its services did not start: reload the page" });
	assert.deepEqual(pillView({ stage: "failed: x" }, 4), { tone: "err", text: "Not started" });
	assert.deepEqual(pillView({ stage: "exited: halt (code 0)" }, 4), { tone: "off", text: "Stopped" });
	assert.deepEqual(pillView({ stage: "exited: stopped from the page (code 0)", "home screen": "52.3 s" }, 4), { tone: "off", text: "Stopped" }, "Stop");
});

test("pillView: a kernel that failed (its panic, or an exit of a panic, trap or fatal error) is Stopped in the error tone, with why", () => {
	const failed = { tone: "err", text: "Stopped", title: "Android stopped: its kernel failed (Details has its log); reload the page" };
	assert.deepEqual(pillView({ stage: "kernel panic (see the log)", "home screen": "52.3 s" }, 4), failed);
	assert.deepEqual(pillView({ stage: "exited: panic: Attempted to kill init! exitcode=0x0000000b (code 253)", "home screen": "52.3 s" }, 4), failed);
	assert.deepEqual(pillView({ stage: "exited: trap: unreachable (code 254)" }, 8), failed);
});

test("pillView: a session a Save ended says so, off, whatever the stage", () => {
	const ended = { tone: "off", text: "This session ended with its Save; reload to start again" };
	assert.deepEqual(pillView({ stage: BOOTED, "home screen": "52.3 s", save: "saved in 41.2 s: ..." }, 4, true), ended, "before the machine's exit");
	assert.deepEqual(pillView({ stage: "exited: snapshot (code 0)", "home screen": "52.3 s" }, 8, true), ended, "after it");
	assert.deepEqual(pillView({ stage: "exited: halt (code 0)" }, 4, false), { tone: "off", text: "Stopped" }, "no Save: Stopped");
});

test("toastFor apk: the end of an install (opened, no app icon, failed) gives a toast that stays; its stages give none", () => {
	assert.deepEqual(toastFor("apk", "Etar.apk (3.1 MiB): opened ws.xsoh.etar 9.8 s after the drop (sent in 0.4 s, installed at 6.1 s, cold start)"),
		{ msg: "Installed and opened: ws.xsoh.etar", stay: true });
	assert.deepEqual(toastFor("apk", "x.apk (1.0 MiB): installed a.b in 5.0 s; it has no app icon (no launcher activity), so there is nothing to open"),
		{ msg: "Installed a.b; it has no app icon to open", stay: true });
	assert.deepEqual(toastFor("apk", "x.apk (1.0 MiB): failed after 3.2 s: INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package a.b signatures do not match newer version; ignoring!"),
		{ msg: "The APK did not install: INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package a.b signatures do not match newer version; ignoring!", stay: true });
	for (const m of [
		"reading the installed packages (0.0 s)",
		"sending 1.0 of 3.0 MiB to Android (0.2 s)",
		"sent in 0.4 s; installing (0.5 s)",
		"installed a.b in 5.0 s; looking for its launcher activity (5.0 s)",
		"installed a.b in 5.0 s; opening a.b/.Main (5.2 s)",
	]) assert.equal(toastFor("apk", `x.apk (3.0 MiB): ${m}`), null, m);
	assert.deepEqual(toastFor("apk", "app (1).apk (12 KiB): opened a.b 2.0 s after the pick (sent in 0.1 s, installed at 1.5 s)"),
		{ msg: "Installed and opened: a.b", stay: true }, "a file name with brackets");
});

test("toastFor apk: a file dropped before Android is ready, or on a visit where none runs, gives a toast that goes", () => {
	assert.deepEqual(toastFor("apk", "x.apk (1.0 MiB): Android is not ready yet (the restore or boot still runs): try again once the home screen shows"),
		{ msg: "Android is not ready yet (the restore or boot still runs): try again once the home screen shows" });
	assert.deepEqual(toastFor("apk", "x.apk (1.0 MiB): no Android runs on this visit (this browser gives the page no WebGL2), so there is nothing to install into"),
		{ msg: "No Android runs on this visit (this browser gives the page no WebGL2), so there is nothing to install into" });
});

test("toastFor: refusals, a restore that fell back, Save's end (it stays) and the per-CPU memory failure give toasts", () => {
	const apkRefused = "Notes.apk: refused, one install at a time (Etar.apk is installing); try again when it is done (at 3.0 s)";
	assert.deepEqual(toastFor("apk refused", apkRefused), { msg: "Notes.apk: refused, one install at a time (Etar.apk is installing); try again when it is done" }, "without the page time");
	assert.deepEqual(toastFor("apk refused", "2 files: drop or pick one APK at a time (at 12.0 s)"), { msg: "2 files: drop or pick one APK at a time" });
	const cpusRefused = "8 CPUs: refused, a Save runs, and no new input reaches Android while it does; try again if the session goes on (at 70.2 s)";
	assert.deepEqual(toastFor("cpus refused", cpusRefused), { msg: "8 CPUs: refused, a Save runs, and no new input reaches Android while it does; try again if the session goes on" });
	const fresh = { msg: "The saved phone did not restore; Android starts fresh" };
	assert.deepEqual(toastFor("snapshot", "not restored: the snapshot's kernel is not this page's; booting LineageOS fresh instead (the status line home screen shows when it is up)"), fresh);
	assert.deepEqual(toastFor("snapshot", "not restored after two tries: a download failed; booting LineageOS fresh instead (the status line home screen shows when it is up)"), fresh);
	assert.deepEqual(toastFor("save", "saved in 14.9 s: home.kwsnap.gz 171.0 MiB (6144.0 MiB raw), data.kwsparse.gz 96.0 MiB, manifest.json (the dark look); this session has ended (stopped at the snapshot), downloading the three files"),
		{ msg: "Saved: the three files are in your downloads", stay: true });
	assert.deepEqual(toastFor("save", "refused: a finger is down on the screen: lift it, then save; the session goes on (60.1 s)"),
		{ msg: "A finger is down on the screen: lift it, then save; the session goes on", stay: true }, "from a capital, without the page time");
	assert.deepEqual(toastFor("kernel", "this boot ran out of the kernel's per-CPU memory; reload the page"),
		{ msg: "Android ran out of per-CPU memory, so some of its services did not start: reload the page", stay: true });
});

test("toastFor save: each stage of a Save (android-gpu.ts saveGpuSnapshot's, with the page time android.ts adds) is a progress toast, without its time", () => {
	const stages: Array<[string, string]> = [
		["reading Android's night mode (the look the snapshot is saved in) (70.1 s)", "Saving: reading Android's night mode (the look the snapshot is saved in)"],
		["quieting Android: waiting for the renderer and the scanout to idle (70.3 s)", "Saving: quieting Android: waiting for the renderer and the scanout to idle"],
		["parking the guest and copying its memory (71.0 s)", "Saving: parking the guest and copying its memory"],
		["copied 2048.0 MiB (731.2 MiB free left out); exporting the data disk (72.4 s)", "Saving: copied 2048.0 MiB (731.2 MiB free left out); exporting the data disk"],
		["encoding the snapshot (1316.8 MiB in use) (73.0 s)", "Saving: encoding the snapshot (1316.8 MiB in use)"],
		["compressing the snapshot: 512.0 of 2048.0 MiB (75.5 s)", "Saving: compressing the snapshot: 512.0 of 2048.0 MiB"],
		["compressing the data disk (82.0 s)", "Saving: compressing the data disk"],
		["hashing 267.0 MiB (86.1 s)", "Saving: hashing 267.0 MiB"],
	];
	for (const [line, msg] of stages) assert.deepEqual(toastFor("save", line), { msg, progress: true }, line);
});

test("toastFor sync: Sync disk's result", () => {
	assert.deepEqual(toastFor("sync", "flushed (91.2 s)"), { msg: "Disk synced" });
	assert.deepEqual(toastFor("sync", "no flush within 10 s"), { msg: "The disk did not sync within 10 s" });
});

test("toastFor: a restore's second try, Save's other lines, other keys and a removed line give none", () => {
	assert.equal(toastFor("snapshot", "not restored: a download failed; trying the restore once more in 0.5 s"), null, "the second try is not the fresh boot");
	assert.equal(toastFor("snapshot", "not restored: a download failed; trying the restore once more: downloading (3.0 s)"), null);
	assert.equal(toastFor("snapshot", "fetching the manifest /lineage/set.json (0.4 s)"), null);
	assert.equal(toastFor("save", "ready: Save snapshot saves this machine as three files and ends the session"), null);
	assert.equal(toastFor("save", "waits: the look (the status line look applied says when it is)"), null);
	assert.equal(toastFor("uptime", "3 s"), null);
	assert.equal(toastFor("stage", "failed: x"), null);
	assert.equal(toastFor("apk", null), null);
	assert.equal(toastFor("kernel", null), null);
});

test("statusLines: the key: value lines in the order written, as #status shows them", () => {
	assert.equal(statusLines({ a: "1", b: "2" }), "a: 1\nb: 2");
	assert.equal(statusLines({}), "");
	assert.equal(statusLines({ stage: BOOTED, "home screen": "52.3 s" }), `stage: ${BOOTED}\nhome screen: 52.3 s`);
});

test("uptimeText: minutes and seconds under an hour, hours and minutes from an hour on", () => {
	assert.equal(uptimeText(724000), "12m 04s");
	assert.equal(uptimeText(3720000), "1h 02m");
	assert.equal(uptimeText(5000), "0m 05s");
	assert.equal(uptimeText(5999), "0m 05s", "whole seconds");
	assert.equal(uptimeText(3599999), "59m 59s");
	assert.equal(uptimeText(3600000), "1h 00m");
	assert.equal(uptimeText(-20), "0m 00s", "a clock that went back");
});

test("stateLine: Running with its facts in order; internet only when known; Starting without uptime; Ended", () => {
	const ui = { cpus: 4, ran: "1080", ended: false, net: "on", runningSince: 0 } as const;
	assert.deepEqual(stateLine(ui, 724000), { tone: "ok", name: "Running", facts: ["4 CPUs", "1080", "internet on", "12m 04s"] });
	assert.deepEqual(stateLine({ ...ui, net: null }, 724000), { tone: "ok", name: "Running", facts: ["4 CPUs", "1080", "12m 04s"] });
	assert.deepEqual(stateLine({ ...ui, net: "off" }, 724000).facts, ["4 CPUs", "1080", "internet off", "12m 04s"]);
	const starting = stateLine({ ...ui, runningSince: null }, 724000);
	assert.deepEqual([starting.name, starting.tone], ["Starting", "warn"]);
	assert.deepEqual(starting.facts, ["4 CPUs", "1080", "internet on"], "no uptime");
	const ended = stateLine({ ...ui, ended: true }, 724000);
	assert.deepEqual([ended.name, ended.tone], ["Ended", "off"]);
	assert.deepEqual(stateLine({ cpus: null, ran: null, ended: false, net: null, runningSince: null }, 0), { tone: "warn", name: "Starting", facts: [] }, "nothing known yet");
});

test("netOfLog: the Wisp's lines set the phone's internet: connected on, unavailable off, closed unknown; others leave it", () => {
	assert.equal(netOfLog("[net] wisp connected: ws://127.0.0.1:8483/ (handshake 12 ms, buffer 128 packets)"), "on");
	assert.equal(netOfLog("[net] wisp server wss://wisp.example/ unavailable; guest network offline"), "off");
	assert.equal(netOfLog("[net] wisp servers wss://a/, wss://b/ unavailable; guest network offline"), "off");
	assert.equal(netOfLog("[net] wisp connection closed"), null);
	assert.equal(netOfLog("[net] the wisp server refused a UDP stream; it may not carry UDP"), undefined);
	assert.equal(netOfLog("[host] android: the machine has ended"), undefined);
});
