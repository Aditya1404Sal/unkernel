// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's view functions (src/android-view.ts): the toast an event gives (toastFor), the
// Details text (statusLines), from the values android.ts and android-apk.ts write; and the running panel's state line
// (stateLine, uptimeText) and the stage's corner dot (stageDot) from the store's fields, and its internet from the
// Wisp client's lines (netOfLog).
//
//   node --test web/test/android-view.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { netOfLog, stageDot, stateLine, statusLines, toastFor, uptimeText } from "../src/android-view.ts";
import { COPY_PRIVATE, FOLDER_REFUSED, SAVE_WAITS_WAKE, filesNotListed, saveRoomLost } from "../src/wasmdroid-text.ts";

const BOOTED = "booting, running (4 CPUs, shared) at 40.2 s";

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

test("toastFor apk: a failure after the app was installed does not say it did not install", () => {
	assert.deepEqual(toastFor("apk", "g.xapk (9.0 MiB): failed after 3.2 s: installed com.example.game, but its game data was not copied: main.1.x.obb: dd: write error"),
		{ msg: "Installed com.example.game, but its game data was not copied: main.1.x.obb: dd: write error", stay: true });
	assert.deepEqual(toastFor("apk", "x.apk (1.0 MiB): failed after 3.2 s: installed a.b, but it did not open: Status: error"),
		{ msg: "Installed a.b, but it did not open: Status: error", stay: true });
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
	assert.deepEqual(toastFor("save", "saved in this browser in 4.2 s (the phone waited 2.9 s, then ran on): 436.1 MiB in 32 pieces, the data disk and its head (the dark look)"),
		{ msg: "Saved in this browser", stay: true }, "Save my phone's end");
	assert.deepEqual(toastFor("save", "refused: This browser keeps too little for a save (120 MB free, 480 MB needed). Download a copy instead. (61.0 s)"),
		{ msg: "This browser keeps too little for a save (120 MB free, 480 MB needed). Download a copy instead.", stay: true }, "the room line as it is");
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
		// Save my phone's wait for the wake's tweaks (android.ts waitForTweaks).
		[`${SAVE_WAITS_WAKE} (12.4 s)`, "Saving: waiting for the phone to finish starting"],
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

test("toastFor: a download says to keep the copy private; a download or a load that failed says why; a copy's save line and a load's stages give none", () => {
	assert.deepEqual(toastFor("download", "downloading wasmdroid-v7-2026-12-09.wasmdroid (440 MB) (62.0 s)"), { msg: COPY_PRIVATE, stay: true });
	assert.deepEqual(toastFor("download", "not downloaded: another tab runs your saved phone (62.0 s)"), { msg: "Another tab runs your saved phone", stay: true });
	assert.equal(toastFor("save", "a copy made in 4.1 s (the phone waited 2.8 s, then ran on): 436.1 MiB in 32 pieces, the data disk and its head (the dark look)"), null);
	assert.deepEqual(toastFor("load", "refused: its manifest is not JSON (12.0 s)"), { msg: "This file was not loaded: its manifest is not JSON.", stay: true });
	assert.equal(toastFor("load", "checking the file: part 3 of 66 (12.0 s)"), null);
	assert.equal(toastFor("load", "loaded wasmdroid-v7-2026-12-09.wasmdroid (440 MB) in 1.9 s; continuing it (14.0 s)"), null);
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

test("stateLine: its facts in order; internet only when known; the uptime only while it runs", () => {
	const ui = { cpus: 4, ran: "1080", ended: false, net: "on", runningSince: 0 } as const;
	assert.deepEqual(stateLine(ui, 724000), ["4 CPUs", "1080", "internet on", "12m 04s"]);
	assert.deepEqual(stateLine({ ...ui, net: null }, 724000), ["4 CPUs", "1080", "12m 04s"]);
	assert.deepEqual(stateLine({ ...ui, net: "off" }, 724000), ["4 CPUs", "1080", "internet off", "12m 04s"]);
	assert.deepEqual(stateLine({ ...ui, runningSince: null }, 724000), ["4 CPUs", "1080", "internet on"], "starting: no uptime");
	assert.deepEqual(stateLine({ ...ui, ended: true }, 724000), ["4 CPUs", "1080", "internet on"], "ended: no uptime");
	assert.deepEqual(stateLine({ cpus: null, ran: null, ended: false, net: null, runningSince: null }, 0), [], "nothing known yet");
	// Last, the transfers' count while any runs (the Transfers tab's running ones), as the mockup's "1 transfer".
	assert.deepEqual(stateLine(ui, 724000, 1), ["4 CPUs", "1080", "internet on", "12m 04s", "1 transfer"]);
	assert.deepEqual(stateLine(ui, 724000, 3).at(-1), "3 transfers");
	assert.deepEqual(stateLine(ui, 724000, 0), stateLine(ui, 724000), "none running: no count");
	const bar = readFileSync(new URL("../src/components/android/StatusBar.tsx", import.meta.url), "utf8");
	assert.match(bar, /const running = useAndroidUi\(\(s\) => transfersRunning\(s\.transfers\)\);/);
	assert.match(bar, /stateLine\(\{ cpus, ran, ended, net, runningSince \}, performance\.now\(\), running\)/);
});

const DOT = { ended: false, runningSince: null, circle: { kind: "starting" }, downloadTotal: 300e6, pieces: null } as const;

test("stageDot: starting shows the start bytes, its light neutral (amber is for warnings only)", () => {
	assert.deepEqual(stageDot({ ...DOT, circle: { kind: "downloading", got: 120e6, total: 300e6 } }),
		{ state: "starting", tone: "off", fill: null, text: "Starting: getting Android (120 of 300 MB)" });
	assert.equal(stageDot(DOT).tone, "off");
	assert.equal(stageDot({ ...DOT, runningSince: 5, pieces: { got: 0, total: 0, done: true } }).tone, "ok", "running: green");
	// The status bar's light takes the tone as its class: no tone is warn now, so it never shows amber for a start.
	const bar = readFileSync(new URL("../src/components/android/StatusBar.tsx", import.meta.url), "utf8");
	assert.match(bar, /<i className=\{`b-led \$\{phone \? dot\.tone : ""\}`\} aria-hidden="true" \/>/);
	assert.equal(stageDot(DOT).text, "Starting: getting Android (300 of 300 MB)", "after Start the start bytes are all here");
	assert.equal(stageDot({ ...DOT, downloadTotal: null }).text, "Starting: getting Android", "no total known");
});

test("stageDot: filling while pieces come", () => {
	const d = stageDot({ ...DOT, runningSince: 5, pieces: { got: 312e6, total: 702e6, done: false } });
	assert.deepEqual([d.state, d.tone, d.text], ["filling", "ok", "Running. Getting the rest of Android in the background: 312 of 702 MB"]);
	assert.ok(Math.abs(d.fill! - 0.444) < 0.001, `fill ${d.fill}`);
	const unplanned = stageDot({ ...DOT, runningSince: 5 });
	assert.deepEqual([unplanned.state, unplanned.fill, unplanned.text], ["filling", 0, "Running. Getting the rest of Android in the background"], "pieces not planned yet");
});

test("stageDot: a filling ring's aria-label moves in steps of 10 %, its tooltip by the MB", () => {
	const dot = (got: number) => stageDot({ ...DOT, runningSince: 5, pieces: { got, total: 700e6, done: false } });
	const words = "Running. Getting the rest of Android in the background";
	assert.equal(dot(0).label, `${words}: 0%`);
	assert.equal(dot(69e6).label, `${words}: 0%`);
	assert.equal(dot(70e6).label, `${words}: 10%`);
	assert.deepEqual([dot(312e6).label, dot(312e6).text], [`${words}: 40%`, `${words}: 312 of 700 MB`]);
	assert.equal(dot(700e6).label, `${words}: 100%`);
	const labels = new Set(Array.from({ length: 701 }, (_, i) => dot(i * 1e6).label));
	assert.equal(labels.size, 11, "0 to 100 % in steps of 10, whatever the MB");
	assert.equal(stageDot({ ...DOT, runningSince: 5 }).label, undefined, "no figure yet: its words are its label");
	assert.equal(stageDot({ ...DOT, runningSince: 5, pieces: { got: 0, total: 0, done: true } }).label, undefined, "ready");
});

test("stageDot: ready at once when no piece is left", () => {
	assert.deepEqual(stageDot({ ...DOT, runningSince: 5, pieces: { got: 0, total: 0, done: true } }),
		{ state: "ready", tone: "ok", fill: null, text: "Running and fully ready: this phone needs nothing more from the network" });
	assert.equal(stageDot({ ...DOT, runningSince: 5, pieces: { got: 702e6, total: 702e6, done: true } }).state, "ready", "after the last piece");
});

test("stageDot: a stopped download stays filling", () => {
	const d = stageDot({ ...DOT, runningSince: 5, pieces: { got: 100e6, total: 702e6, done: false } });
	assert.deepEqual([d.state, d.text], ["filling", "Running. Getting the rest of Android in the background: 100 of 702 MB"]);
});

test("stageDot: a phone that reads Android from the network says Running only", () => {
	const network = { got: 0, total: 0, done: true, network: true } as const;
	assert.deepEqual(stageDot({ ...DOT, runningSince: 5, pieces: network }), { state: "running", tone: "ok", fill: null, text: "Running" });
	assert.equal(stageDot({ ...DOT, pieces: network }).state, "starting", "until touchable");
	assert.equal(stageDot({ ...DOT, ended: true, runningSince: 5, pieces: network }).state, "ended");
});

test("stageDot: ended wins", () => {
	const ended = { state: "ended", tone: "off", fill: null, text: "Ended" };
	assert.deepEqual(stageDot({ ...DOT, ended: true }), ended);
	assert.deepEqual(stageDot({ ...DOT, ended: true, runningSince: 5, pieces: { got: 100e6, total: 702e6, done: false } }), ended);
	assert.deepEqual(stageDot({ ...DOT, ended: true, runningSince: 5, pieces: { got: 0, total: 0, done: true } }), ended);
});

test("netOfLog: the Wisp's lines set the phone's internet: connected on, unavailable off, closed unknown; others leave it", () => {
	assert.equal(netOfLog("[net] wisp connected: ws://127.0.0.1:8483/ (handshake 12 ms, buffer 128 packets)"), "on");
	assert.equal(netOfLog("[net] wisp server wss://wisp.example/ unavailable; guest network offline"), "off");
	assert.equal(netOfLog("[net] wisp servers wss://a/, wss://b/ unavailable; guest network offline"), "off");
	assert.equal(netOfLog("[net] wisp connection closed"), null);
	assert.equal(netOfLog("[net] the wisp server refused a UDP stream; it may not carry UDP"), undefined);
	assert.equal(netOfLog("[host] android: the machine has ended"), undefined);
});

test("toastFor apk room: the line, and it stays", () => {
	const v = "After this install, this phone can no longer be saved: its new data would be about 1.2 GB, and a save holds at most 1.1 GB. Remove the app to save again.";
	assert.deepEqual(toastFor("apk room", v), { msg: v, stay: true });
});

test("toastFor: files' failure and Save's refusal stay, a refusal shows, progress and ends give none; files room stays", () => {
	assert.deepEqual(toastFor("files", "failed: The files did not go in: No space left on device"), { msg: "The files did not go in: No space left on device", stay: true });
	assert.deepEqual(toastFor("files", `refused: ${FOLDER_REFUSED}`), { msg: FOLDER_REFUSED });
	assert.deepEqual(toastFor("files", "refused: a file transfer runs; try again when it is done"), { msg: "A file transfer runs; try again when it is done" });
	assert.deepEqual(toastFor("files", "not saved: Could not save photo.jpg: No such file"), { msg: "Could not save photo.jpg: No such file", stay: true });
	assert.equal(toastFor("files", "sending 1 of 3: a.pdf, 1.0 of 2.0 MiB (3.1 s)"), null);
	assert.equal(toastFor("files", "sent 3 files, 12.0 MiB in 4.1 s: a.pdf, a (1).pdf, song.mp3"), null);
	assert.equal(toastFor("files", null), null);
	assert.deepEqual(toastFor("files room", saveRoomLost(1.3e9, 1.2e9, false, "these files")), { msg: saveRoomLost(1.3e9, 1.2e9, false, "these files"), stay: true });
	assert.deepEqual(toastFor("files index", filesNotListed(["a.pdf"])), { msg: filesNotListed(["a.pdf"]), stay: true });
});
