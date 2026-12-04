// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's view functions (src/android-view.ts): what the top bar shows for the status lines
// android.ts writes (stageView: the boot ring and its text, or a state pill: pillView), the toast an event gives
// (toastFor), and the Details text (statusLines), from the values android.ts and android-apk.ts write.
//
//   node --test web/test/android-view.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { pillView, stageView, statusLines, toastFor } from "../src/android-view.ts";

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

test("stageView: a page that could not start, a failure or a kernel panic is Not started; an exit is Stopped", () => {
	const off = (text: string) => ({ busy: false, phase: text, text, p: 1 });
	assert.deepEqual(stageView({ stage: "failed: x" }, 5), off("Not started"));
	assert.deepEqual(stageView({ stage: "not started: this browser gives the page no WebGL2 (the card in the phone's place says more)" }, 1), off("Not started"));
	assert.deepEqual(stageView({ stage: "kernel panic (see the log)" }, 30), off("Not started"));
	assert.deepEqual(stageView({ stage: "exited: halt (code 0)" }, 90), off("Stopped"));
	assert.deepEqual(stageView({ stage: "exited: stopped from the page (code 0)", "home screen": "52.3 s" }, 90), off("Stopped"), "an exit after the home screen");
});

test("pillView: Running with the CPU count (ok), a per-CPU memory failure (warn), Not started (err), Stopped (off)", () => {
	assert.deepEqual(pillView({ stage: BOOTED, "home screen": "52.3 s" }, 4), { tone: "ok", text: "Running · 4 CPUs" });
	assert.deepEqual(pillView({ stage: RESTORED }, 8), { tone: "ok", text: "Running · 8 CPUs" });
	assert.deepEqual(pillView({ stage: RESTORED }, undefined), { tone: "ok", text: "Running" }, "no count known");
	assert.deepEqual(pillView({ stage: BOOTED, "home screen": "57.0 s", kernel: "this boot ran out of the kernel's per-CPU memory; reload the page" }, 8),
		{ tone: "warn", text: "Running · 8 CPUs" });
	assert.deepEqual(pillView({ stage: "failed: x" }, 4), { tone: "err", text: "Not started" });
	assert.deepEqual(pillView({ stage: "exited: halt (code 0)" }, 4), { tone: "off", text: "Stopped" });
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
	assert.deepEqual(toastFor("apk refused", apkRefused), { msg: apkRefused });
	const cpusRefused = "8 CPUs: refused, a Save runs, and no new input reaches Android while it does; try again if the session goes on (at 70.2 s)";
	assert.deepEqual(toastFor("cpus refused", cpusRefused), { msg: cpusRefused });
	const fresh = { msg: "The saved phone did not restore; Android starts fresh" };
	assert.deepEqual(toastFor("snapshot", "not restored: the snapshot's kernel is not this page's; booting LineageOS fresh instead (the status line home screen shows when it is up)"), fresh);
	assert.deepEqual(toastFor("snapshot", "not restored after two tries: a download failed; booting LineageOS fresh instead (the status line home screen shows when it is up)"), fresh);
	assert.deepEqual(toastFor("save", "saved in 14.9 s: home.kwsnap.gz 171.0 MiB (6144.0 MiB raw), data.kwsparse.gz 96.0 MiB, manifest.json (the dark look); this session has ended (stopped at the snapshot), downloading the three files"),
		{ msg: "Saved: the three files are in your downloads", stay: true });
	assert.deepEqual(toastFor("save", "refused: a finger is down on the screen: lift it, then save; the session goes on (60.1 s)"),
		{ msg: "a finger is down on the screen: lift it, then save; the session goes on (60.1 s)", stay: true });
	assert.deepEqual(toastFor("kernel", "this boot ran out of the kernel's per-CPU memory; reload the page"), { msg: "Android ran out of per-CPU memory; see Details" });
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
