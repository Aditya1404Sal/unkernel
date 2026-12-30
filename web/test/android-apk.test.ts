// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's APK install (src/android-apk.ts) without a DOM or a kernel: the code paths read
// from `cmd package list packages -f` (codePaths), Android's reason from `cmd package install`'s output
// (androidReason), the installs the page refuses before any guest command (apkInstall: one at a time, and none
// while the page is busy), and what the page's Install APK button is told while one runs (setBusy), against a fake
// machine and fake page elements, and the hook a drop's or a pick's APK calls first (onTake); and the toasts the page
// shows for the status lines a run writes (android-view.ts toastFor reads their texts); where a drop goes, on the stage's
// targets (Install the app, Add to Download), on the Files panel's drop area or outside them, and what a drag tells the
// page (its targets and the one under the pointer); and a bundle's install session (installSession, apkInstall) against a
// fake Android that answers as Android 17 measured.
//
//   node --test web/test/android-apk.test.ts
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { androidReason, apkInstall, codePaths, freeBytes, installSession, OBB_ROOT, OBB_STAGE, OBB_USER, plainReason, saveRoomAfter, writeGameData, type ApkRun } from "../src/android-apk.ts";
import { bundlePlan, damaged, gameNoRoom, REFUSE_AAB, REFUSE_UNKNOWN } from "../src/android-bundle.ts";
import { dragTargets, dropTargetsOf, type DropUi } from "../src/android-drop.ts";
import { androidUi, uiDrop } from "../src/android-ui.ts";
import { filesFlow } from "../src/files-flow.ts";
import { toastFor } from "../src/android-view.ts";
import { FOLDER_REFUSED, LOAD_NOT_NOW, saveRoomLost } from "../src/wasmdroid-text.ts";
import { NOT_ZIP, zipDirectory } from "../src/zip-read.ts";
import { makeZip, zipFile, type FixtureEntry } from "./zip-fixture.ts";

/** A machine whose exec answers with `answer` and records each call. */
function fakeVm(answer: (cmd: string, args: string[]) => Promise<ExecResult>) {
	const calls: string[][] = [];
	const vm = {
		exec: (cmd: string, args: string[]) => {
			calls.push([cmd, ...args]);
			return answer(cmd, args);
		},
		spawn: () => Promise.reject(new Error("no spawn in this test")),
	};
	return { vm: vm as unknown as KernelHandle, calls };
}
const done = (stdout: string, exitCode = 0, stderr = ""): Promise<ExecResult> => Promise.resolve({ stdout, stderr, exitCode } as ExecResult);

test("codePaths: each package's code path, the path's own '=' kept, other lines left out", async () => {
	const { vm, calls } = fakeVm(() => done([
		"package:/data/app/~~AbC1==/ws.xsoh.etar-XyZ2==/base.apk=ws.xsoh.etar",
		"package:/system/app/Calculator/Calculator.apk=org.fossify.math\r",
		"package:/data/app/~~q=w==/odd=name-1==/base.apk=com.example.odd",
		"",
		"WARNING: linker: something unrelated",
		"package:=no.path",
	].join("\n")));
	const m = await codePaths(vm);
	assert.deepEqual(calls, [["cmd", "package", "list", "packages", "-f"]]);
	assert.deepEqual([...m], [
		["ws.xsoh.etar", "/data/app/~~AbC1==/ws.xsoh.etar-XyZ2==/base.apk"],
		["org.fossify.math", "/system/app/Calculator/Calculator.apk"],
		["com.example.odd", "/data/app/~~q=w==/odd=name-1==/base.apk"],
	]);
});

test("codePaths: a failed list is an error with Android's text", async () => {
	const { vm } = fakeVm(() => done("", 255, "Failure calling service package: Broken pipe (32)\n"));
	await assert.rejects(codePaths(vm), /cmd package list packages -f: Failure calling service package: Broken pipe \(32\)$/);
	const { vm: quiet } = fakeVm(() => done("", 1));
	await assert.rejects(codePaths(quiet), /cmd package list packages -f: exit 1$/);
});

test("androidReason: the text in Failure [...], brackets inside it kept; else the whole output", () => {
	assert.equal(androidReason("Performing Streamed Install\nFailure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package ws.xsoh.etar signatures do not match newer version; ignoring!]\n"),
		"INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package ws.xsoh.etar signatures do not match newer version; ignoring!");
	assert.equal(androidReason("Failure [INSTALL_PARSE_FAILED_NOT_APK: Failed to parse /data/app/vmdl1.tmp/base.apk: Failed to load asset path [x]]"),
		"INSTALL_PARSE_FAILED_NOT_APK: Failed to parse /data/app/vmdl1.tmp/base.apk: Failed to load asset path [x]");
	assert.equal(androidReason("Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]  \nsome later line"), "INSTALL_FAILED_INSUFFICIENT_STORAGE");
	assert.equal(androidReason("  Error: Unknown option: -Q\n"), "Error: Unknown option: -Q", "no Failure [...]: the output");
});

/** apkInstall on fake page elements: `pick(file)` is a file picked with Install APK; `busy` what setBusy was told, `shares` its progress. */
function page(busy?: () => string | undefined, dataBlocks?: () => number | undefined, installed?: (pkg: string) => void) {
	(globalThis as { document?: unknown }).document ??= { addEventListener: () => {} };
	const statuses: Array<[string, string]> = [];
	const cleared: string[] = [];
	let change: (() => void) | undefined;
	const input = { files: null as unknown, value: "", click: () => {}, addEventListener: (t: string, f: () => void) => { if (t === "change") change = f; } };
	const zone = { contains: () => false, classList: { toggle: () => {}, remove: () => {} } };
	const told: Array<[boolean, string]> = [];
	const shares: Array<number | null | undefined> = [];
	const explained = { n: 0 };
	const apk = apkInstall({
		zone: zone as unknown as HTMLElement, setBusy: (b, label, share) => void (told.push([b, label]), shares.push(share)), input: input as unknown as HTMLInputElement,
		status: (k, v) => void (v === null ? cleared.push(k) : statuses.push([k, v])), log: () => {}, busy, explain: () => void explained.n++, dataBlocks, installed,
	});
	const pick = (f: File) => {
		input.files = [f];
		change!();
	};
	return { apk, statuses, cleared, pick, busy: told, shares, explained };
}
const apkFile = (name: string) => new File([new Uint8Array(4096)], name);

test("a second file while one installs is refused, with no guest command for it", async () => {
	const p = page();
	const { vm, calls } = fakeVm(() => new Promise<ExecResult>(() => {})); // the first install's list never ends
	p.apk.ready(vm);
	p.pick(apkFile("Etar.apk"));
	p.pick(apkFile("Notes.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual(p.apk.runs.map((r) => r.result), ["running", "refused"]);
	assert.equal(calls.length, 1, "only the first install's list");
	assert.match(p.apk.runs[1]!.message!, /^Notes\.apk: refused, one install at a time \(Etar\.apk is installing\); try again when it is done$/);
	assert.equal(p.statuses.at(-1)![0], "apk refused");
	assert.deepEqual(p.busy, [[true, "Installing…"]], "the first install runs on");
	assert.deepEqual(p.cleared, [], "the running install's line stays");
});

test("a file while the page is busy (a Save runs) is refused, with no guest command", async () => {
	let why: string | undefined = "a Save runs, and no new input reaches Android while it does; try again if the session goes on";
	const p = page(() => why);
	const { vm, calls } = fakeVm(() => done("", 1, "no list here"));
	p.apk.ready(vm);
	p.pick(apkFile("Etar.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(p.apk.runs[0]!.result, "refused");
	assert.deepEqual(calls, [], "nothing reached Android");
	assert.equal(p.apk.runs[0]!.message, `Etar.apk: refused, ${why}`);
	assert.deepEqual(p.statuses.at(-1)![0], "apk refused");
	assert.deepEqual(p.busy, [], "the button stays as it was");
	// Once the page is no longer busy, a file installs (here it fails at the list, after asking Android for it).
	why = undefined;
	p.pick(apkFile("Etar.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(p.apk.runs[1]!.result, "failed");
	assert.deepEqual(calls, [["cmd", "package", "list", "packages", "-f"]]);
	assert.match(p.apk.runs[1]!.message!, /cmd package list packages -f: no list here$/);
	assert.deepEqual(p.busy, [[true, "Installing…"], [false, "Install APK"]]);
});

test("setBusy: an install records Installing… when it starts and Install APK at its end; a file before Android is ready records nothing", async () => {
	const p = page();
	p.pick(apkFile("Early.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(p.apk.runs[0]!.result, "failed");
	assert.match(p.statuses.at(-1)![1], /^Early\.apk \(4 KiB\): Android is not ready yet /);
	assert.deepEqual(p.busy, [], "no install ran");
	let answer: (r: ExecResult) => void = () => {};
	const { vm } = fakeVm(() => new Promise<ExecResult>((r) => { answer = r; }));
	p.apk.ready(vm);
	p.pick(apkFile("Etar.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual(p.busy, [[true, "Installing…"]]);
	answer({ stdout: "", stderr: "no list here", exitCode: 1 } as ExecResult);
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual(p.busy, [[true, "Installing…"], [false, "Install APK"]]);
	assert.match(p.statuses.at(-1)![1], /^Etar\.apk \(4 KiB\): failed after \d+\.\d s: cmd package list packages -f: no list here$/);
});

test("installing(): the file an install runs for, none before it, after it or for a refused file (a change of CPUs waits for it)", async () => {
	let why: string | undefined = "a Save runs";
	const p = page(() => why);
	assert.equal(p.apk.installing(), undefined, "no install yet");
	let answer: (r: ExecResult) => void = () => {};
	const { vm } = fakeVm(() => new Promise<ExecResult>((r) => { answer = r; }));
	p.apk.ready(vm);
	p.pick(apkFile("Notes.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(p.apk.runs[0]!.result, "refused");
	assert.equal(p.apk.installing(), undefined, "a refused file installs nothing");
	why = undefined;
	p.pick(apkFile("Etar.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(p.apk.installing(), "Etar.apk");
	answer({ stdout: "", stderr: "no list here", exitCode: 1 } as ExecResult);
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(p.apk.runs[1]!.result, "failed");
	assert.equal(p.apk.installing(), undefined, "none once it ended");
});

/** A `cmd package install` that reads the whole file and says Success. */
function installs() {
	const text = (t: string) => new ReadableStream<Uint8Array>({ start(c) { if (t) c.enqueue(new TextEncoder().encode(t)); c.close(); } });
	return () => Promise.resolve({ stdin: new WritableStream(), stdout: text("Success\n"), stderr: text(""), ended: Promise.resolve({ type: "exit", code: 0 }), kill: () => {} });
}

test("the status lines of real runs give the page's toasts: an app opened, a failure, a refusal, a file before Android is ready", async () => {
	const toasts = (statuses: Array<[string, string]>) => statuses.map(([k, v]) => toastFor(k, v)).filter((t) => t !== null);
	const before = "package:/system/app/Calculator/Calculator.apk=org.fossify.math";
	let lists = 0;
	const { vm } = fakeVm((cmd, args) => {
		const a = args.join(" ");
		if (a === "package list packages -f") return done(lists++ ? `${before}\npackage:/data/app/~~A1==/ws.xsoh.etar-B2==/base.apk=ws.xsoh.etar` : before);
		if (a.startsWith("package resolve-activity")) return done("priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=false\nws.xsoh.etar/.AllInOneActivity\n");
		if (a.startsWith("activity start-activity")) return done("Starting: Intent { act=android.intent.action.MAIN }\nStatus: ok\nLaunchState: COLD\n");
		return done("", 1, `no ${cmd} ${a}`);
	});
	(vm as unknown as { spawn: unknown }).spawn = installs();
	const early = page();
	early.pick(apkFile("Early.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual(toasts(early.statuses), [{ msg: "Android is not ready yet (the restore or boot still runs): try again once the home screen shows" }]);
	const p = page();
	p.apk.ready(vm);
	p.pick(apkFile("Etar.apk"));
	p.pick(apkFile("Notes.apk"));
	await new Promise((r) => setTimeout(r, 50));
	assert.equal(p.apk.runs[0]!.result, "opened", JSON.stringify(p.apk.runs[0]));
	assert.ok(p.statuses.filter(([k]) => k === "apk").length >= 4, "the install's stages were written");
	assert.deepEqual(toasts(p.statuses), [
		{ msg: "Notes.apk: refused, one install at a time (Etar.apk is installing); try again when it is done" },
		{ msg: "Installed and opened: ws.xsoh.etar", stay: true },
	], "one toast for the refusal and one for the end; the stages give none");
	const { vm: broken } = fakeVm(() => done("", 1, "no list here"));
	const f = page();
	f.apk.ready(broken);
	f.pick(apkFile("Etar.apk"));
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual(toasts(f.statuses), [{ msg: "The APK did not install: cmd package list packages -f: no list here", stay: true }]);
});

test("setBusy's progress: the share of the file's bytes sent, null while Android installs, then the tile goes back", async () => {
	let lists = 0;
	const { vm } = fakeVm((_cmd, args) => (args.join(" ") === "package list packages -f" ? done(lists++ ? "package:/data/app/~~A1==/a.b-B2==/base.apk=a.b" : "") : done("No activity found\n")));
	(vm as unknown as { spawn: unknown }).spawn = installs();
	const p = page();
	p.apk.ready(vm);
	p.pick(apkFile("Etar.apk"));
	await new Promise((r) => setTimeout(r, 50));
	assert.equal(p.apk.runs[0]!.result, "no-icon", JSON.stringify(p.apk.runs[0]));
	assert.deepEqual(p.shares, [null, 1, null, undefined], "no number before the send, its bytes while it runs, none while Android installs");
	assert.deepEqual(p.busy.at(-1), [false, "Install APK"]);
});

test("setBusy's progress: a file sent in several chunks within 250 ms tells its whole share before Android installs", async () => {
	let lists = 0;
	const { vm } = fakeVm((_cmd, args) => (args.join(" ") === "package list packages -f" ? done(lists++ ? "package:/data/app/~~A1==/a.b-B2==/base.apk=a.b" : "") : done("No activity found\n")));
	(vm as unknown as { spawn: unknown }).spawn = installs();
	const p = page();
	p.apk.ready(vm);
	// Four 64 KiB chunks (a File of four parts streams one each): the 250 ms steps show the first only.
	p.pick(new File(Array.from({ length: 4 }, () => new Uint8Array(65536)), "Big.apk"));
	await new Promise((r) => setTimeout(r, 100));
	assert.equal(p.apk.runs[0]!.result, "no-icon");
	assert.deepEqual(p.shares, [null, 0.25, 1, null, undefined], "full (1) before the installing line's none");
	assert.match(p.statuses.filter(([k]) => k === "apk").map(([, v]) => v).find((v) => v.includes("sending 0.3 of 0.3 MiB")) ?? "", /Big\.apk \(256 KiB\): sending 0\.3 of 0\.3 MiB to Android/);
});

const SPLIT = "This file is not a complete, signed APK. If it came out of a bundle, install the whole bundle file (.apks, .xapk or .apkm).";
test("plainReason: one plain sentence per Android reason", () => {
	const cases: [string, string][] = [
		["INSTALL_FAILED_NO_MATCHING_ABIS: Failed to extract native libraries, res=-113", "This app has no version for 64-bit ARM phones."],
		["INSTALL_FAILED_MISSING_SHARED_LIBRARY: Package requires unavailable shared library x", "This app needs a system library this phone does not have."],
		["INSTALL_FAILED_OLDER_SDK: Dependency", "This app needs a newer Android version."],
		["INSTALL_PARSE_FAILED_NOT_APK: not an apk", SPLIT],
		["INSTALL_PARSE_FAILED_NO_CERTIFICATES: none", SPLIT],
		["INSTALL_FAILED_INSUFFICIENT_STORAGE", "The phone has no room for this app."],
		["INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures", "A different version of this app with another signature is installed."],
		["INSTALL_FAILED_VERSION_DOWNGRADE", "A newer version of this app is already installed."],
		["INSTALL_FAILED_DEXOPT: x", "Android refused this app: INSTALL_FAILED_DEXOPT: x."],
	];
	for (const [reason, want] of cases) assert.equal(plainReason(reason), want);
});

test("a .wasmdroid file dropped on the phone, or picked, goes to the load path and never to an install; any other file keeps the install path", async () => {
	// A document whose listeners the test calls, and DOM nodes for the drop's target (the phone's zone).
	const listeners: Record<string, (e: unknown) => void> = {};
	const g = globalThis as { document?: unknown; Node?: unknown };
	const was = { document: g.document, Node: g.Node };
	class FakeNode {}
	g.document = { addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; } };
	g.Node ??= FakeNode;
	try {
		const target = new (g.Node as typeof FakeNode)();
		const loaded: string[] = [];
		const statuses: Array<[string, string]> = [];
		let change: (() => void) | undefined;
		const input = { files: null as unknown, value: "", addEventListener: (t: string, f: () => void) => { if (t === "change") change = f; } };
		const zone = { contains: (n: unknown) => n === target, classList: { toggle: () => {}, remove: () => {} } };
		const apk = apkInstall({
			zone: zone as unknown as HTMLElement, setBusy: () => {}, input: input as unknown as HTMLInputElement, status: (k, v) => void (v !== null && statuses.push([k, v])), log: () => {},
			saveFile: (f) => void loaded.push(f.name),
		});
		const { vm, calls } = fakeVm(() => done("", 1, "no list here"));
		apk.ready(vm);
		const drop = (files: File[]) => listeners.drop!({ dataTransfer: { types: ["Files"], files }, target, preventDefault: () => {} });
		drop([apkFile("wasmdroid-v7-2026-12-09.wasmdroid")]);
		input.files = [apkFile("Phone.WASMDROID")];
		change!();
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(loaded, ["wasmdroid-v7-2026-12-09.wasmdroid", "Phone.WASMDROID"]);
		assert.equal(apk.runs.length, 0, "no install run for a saved phone's file");
		assert.deepEqual(calls, [], "nothing reached Android");
		// Two files (one a .wasmdroid) and an APK keep today's path: a refusal, and an install.
		drop([apkFile("a.wasmdroid"), apkFile("Etar.apk")]);
		drop([apkFile("Etar.apk")]);
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(loaded.length, 2);
		assert.match(statuses.find(([k]) => k === "apk refused")![1], /^2 files: drop or pick one APK at a time/);
		assert.equal(apk.runs.length, 1);
		assert.equal(apk.runs[0]!.file, "Etar.apk");
	} finally {
		g.document = was.document;
		g.Node = was.Node;
	}
});

test("onTake: a drop's or a pick's one APK is the person's input before any guest command; a saved phone's file and two files are not", async () => {
	const listeners: Record<string, (e: unknown) => void> = {};
	const g = globalThis as { document?: unknown; Node?: unknown };
	const was = { document: g.document, Node: g.Node };
	class FakeNode {}
	g.document = { addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; } };
	g.Node ??= FakeNode;
	try {
		const target = new (g.Node as typeof FakeNode)();
		const seen: string[] = [];
		let change: (() => void) | undefined;
		const input = { files: null as unknown, value: "", addEventListener: (t: string, f: () => void) => { if (t === "change") change = f; } };
		const zone = { contains: (n: unknown) => n === target, classList: { toggle: () => {}, remove: () => {} } };
		const apk = apkInstall({
			zone: zone as unknown as HTMLElement, setBusy: () => {}, input: input as unknown as HTMLInputElement, status: () => {}, log: () => {},
			saveFile: () => void seen.push("load"), onTake: () => void seen.push("take"),
		});
		const { vm } = fakeVm((cmd) => (seen.push(cmd), done("", 1, "no list here")));
		apk.ready(vm);
		const drop = (files: File[]) => listeners.drop!({ dataTransfer: { types: ["Files"], files }, target, preventDefault: () => {} });
		drop([apkFile("Etar.apk")]);
		await new Promise((r) => setTimeout(r, 10));
		input.files = [apkFile("Notes.apk")];
		change!();
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(seen, ["take", "cmd", "take", "cmd"], "each before its install's first command");
		seen.length = 0;
		drop([apkFile("Phone.wasmdroid")]);
		drop([apkFile("a.apk"), apkFile("b.apk")]);
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(seen, ["load"]);
	} finally {
		g.document = was.document;
		g.Node = was.Node;
	}
});

/** Where a drop or a drag lands in targetPage: a stage target, Files' drop area, or elsewhere on the page. */
type On = "install" | "download" | "files" | "other";
/**
 * apkInstall with the drop targets' options and a recording document: `drop(items, on)` drops there, `ev(types, on)` is a
 * drag event there with file items of those types (the browser shows no names before the drop). `files` replaces the
 * recording of what goes into the phone.
 */
function targetPage(o: { files?: (files: File[], folders: number, onTarget: boolean) => void } = {}) {
	const listeners: Record<string, (e: unknown) => void> = {};
	const g = globalThis as { document?: unknown; Node?: unknown };
	const was = { document: g.document, Node: g.Node };
	g.document = { addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; } };
	class FakeNode {}
	g.Node ??= FakeNode;
	const el: Record<On, object> = { install: {}, download: {}, files: {}, other: {} };
	const sent: Array<{ files: string[]; folders: number; onTarget: boolean }> = [];
	const drags: Array<DropUi | null> = [];
	const loads: string[] = [];
	const statuses: Array<[string, string]> = [];
	let change: (() => void) | undefined;
	const input = { files: null as unknown, value: "", addEventListener: (t: string, f: () => void) => { if (t === "change") change = f; } };
	const zone = { contains: () => false, classList: { toggle: () => {}, remove: () => {} } };
	const a = android();
	const apk = apkInstall({
		zone: zone as unknown as HTMLElement, setBusy: () => {}, input: input as unknown as HTMLInputElement, status: (k, v) => void (v !== null && statuses.push([k, v])), log: () => {},
		saveFile: (f) => void loads.push(f.name), drag: (d) => void drags.push(d),
		targetAt: (t) => (t === el.install ? "install" : t === el.download ? "download" : t === el.files ? "files" : null),
		files: o.files ?? ((files, folders, onTarget) => void sent.push({ files: files.map((f) => f.name), folders, onTarget })),
	});
	apk.ready(a.vm);
	const entry = (dir: boolean) => ({ isDirectory: dir });
	const drop = (specs: Array<string | { dir: string }>, on: On = "other") => listeners.drop!({
		dataTransfer: {
			types: ["Files"], files: [],
			items: specs.map((s) => typeof s === "string"
				? { kind: "file", getAsFile: () => apkFile(s), webkitGetAsEntry: () => entry(false) }
				: { kind: "file", getAsFile: () => apkFile(s.dir), webkitGetAsEntry: () => entry(true) }),
		},
		target: el[on], preventDefault: () => {},
	});
	const ev = (types: string[], on: On) => ({
		dataTransfer: { types: ["Files"], dropEffect: "", files: [], items: types.map((type) => ({ kind: "file", type, getAsFile: () => null })) },
		target: el[on], relatedTarget: null, preventDefault: () => {},
	});
	const pick = (f: File) => {
		input.files = [f];
		change!();
	};
	return { apk, a, sent, drags, loads, statuses, drop, ev, pick, listeners, restore: () => { g.document = was.document; g.Node = was.Node; } };
}
const BOTH = ["install", "download"], DOWNLOAD_ONLY = ["download"];

test("apkInstall with files: a photo outside a target goes in, with no install run and no REFUSE_UNKNOWN", async () => {
	const p = targetPage();
	try {
		p.drop(["photo.jpg"]);
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(p.sent, [{ files: ["photo.jpg"], folders: 0, onTarget: false }]);
		assert.equal(p.apk.runs.length, 0);
		assert.deepEqual(p.a.calls, []);
		assert.deepEqual(p.statuses, []);
	} finally { p.restore(); }
});

test("apkInstall with files: an APK and a photo outside a target: the APK installs and the photo goes in", async () => {
	const p = targetPage();
	try {
		p.drop(["Etar.apk", "photo.jpg"]);
		await waitFor(() => p.apk.runs.length === 1, "the install run");
		assert.equal(p.apk.runs[0]!.file, "Etar.apk");
		assert.deepEqual(p.sent, [{ files: ["photo.jpg"], folders: 0, onTarget: false }]);
	} finally { p.restore(); }
});

test("apkInstall with files: two APKs and a photo outside a target: today's 'one APK at a time' refusal, and the photo goes in", async () => {
	const p = targetPage();
	try {
		p.drop(["a.apk", "b.apk", "photo.jpg"]);
		await new Promise((r) => setTimeout(r, 10));
		assert.match(p.statuses.find(([k]) => k === "apk refused")![1], /^2 files: drop or pick one APK at a time/);
		assert.equal(p.apk.runs.length, 0);
		assert.deepEqual(p.sent, [{ files: ["photo.jpg"], folders: 0, onTarget: false }]);
	} finally { p.restore(); }
});

test('drop: an .apk on "Add to Download" goes to Download, on "Install the app" installs, outside a target installs', async () => {
	const p = targetPage();
	try {
		p.drop(["Etar.apk"], "download");
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(p.sent, [{ files: ["Etar.apk"], folders: 0, onTarget: true }], "into the phone's Download folder");
		assert.equal(p.apk.runs.length, 0, "no install");
		p.drop(["Etar.apk"], "install");
		await ended(p);
		p.drop(["Notes.apk"]);
		await ended(p, 2);
		assert.deepEqual(p.apk.runs.map((r) => [r.file, r.via]), [["Etar.apk", "drop"], ["Notes.apk", "drop"]], "both went to the install path");
		assert.equal(p.apk.runs[0]!.result, "opened");
		assert.equal(p.sent.length, 1, "neither went to Download");
		// A photo on Install the app is refused there with today's words, as Install APK refuses a picked one.
		p.drop(["photo.jpg"], "install");
		await ended(p, 3);
		assert.equal(p.apk.runs[2]!.message, `photo.jpg: refused, ${REFUSE_UNKNOWN} See "Will my app work?"`);
		assert.equal(p.sent.length, 1);
	} finally { p.restore(); }
});

test("drop: a .wasmdroid file loads the phone before Start and is refused while one runs", async () => {
	const p = targetPage();
	const was = androidUi.get();
	try {
		// Before Start the stage shows no target, so the drop is outside one: the page's load.
		androidUi.set({ runningSince: null, ended: false, saving: false, drop: null });
		uiDrop({ targets: dragTargets({ items: [{ kind: "file", type: "" }] }), at: null });
		assert.equal(androidUi.get().drop, null);
		p.drop(["Phone.wasmdroid"]);
		// While a phone runs, its drag shows both targets (its name is hidden until the drop): Install the app loads it too.
		androidUi.set({ runningSince: 1 });
		uiDrop({ targets: dragTargets({ items: [{ kind: "file", type: "" }] }), at: null });
		assert.deepEqual(androidUi.get().drop, { targets: BOTH, at: null });
		p.drop(["Phone.wasmdroid"], "install");
		p.drop(["Phone.wasmdroid"]);
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(p.loads, ["Phone.wasmdroid", "Phone.wasmdroid", "Phone.wasmdroid"]);
		assert.equal(p.apk.runs.length, 0, "no install run for a saved phone's file");
		assert.deepEqual(p.a.calls, [], "nothing reached Android");
		// Add to Download keeps it as a file in the phone.
		p.drop(["Phone.wasmdroid"], "download");
		assert.deepEqual(p.sent, [{ files: ["Phone.wasmdroid"], folders: 0, onTarget: true }]);
		// By its name it is no app: Add to Download alone, and outside that target it still goes to the load.
		assert.deepEqual(dropTargetsOf(["Phone.wasmdroid"]), DOWNLOAD_ONLY);
		androidUi.set({ runningSince: null });
		p.drop(["Phone.wasmdroid"]);
		assert.deepEqual(p.loads, ["Phone.wasmdroid", "Phone.wasmdroid", "Phone.wasmdroid", "Phone.wasmdroid"], "outside a target before Start: the load");
		// The page's load is android.ts's loadSaveFile, which refuses with today's words once a phone runs.
		const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
		assert.match(src, /\n\tsaveFile: \(f\) => void loadSaveFile\(f\),\n/);
		const at = src.indexOf("async function loadSaveFile("), load = src.slice(at, src.indexOf("\n}\n", at));
		assert.match(load, /\n\tif \(androidUi\.get\(\)\.phase !== "landing"\) return say\(`refused: \$\{LOAD_NOT_NOW\}`\);\n/);
		assert.equal(LOAD_NOT_NOW, "a saved phone loads from a file before Start: reload the page, then load it");
	} finally {
		androidUi.set({ runningSince: was.runningSince, ended: was.ended, saving: was.saving, drop: null });
		p.restore();
	}
});

test("drop: a folder is refused with today's words", async () => {
	const lines: Array<[string, string | null]> = [];
	const flow = filesFlow({ status: (k, v) => void lines.push([k, v]), log: () => {}, toast: () => {}, busy: () => undefined, dataBlocks: () => undefined, download: () => {}, reduced: () => true });
	const p = targetPage({ files: (fs, folders, onTarget) => flow.take(fs, folders, onTarget ? "target" : "drop") });
	try {
		for (const on of ["install", "download", "files", "other"] as const) p.drop([{ dir: "Holiday" }], on);
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(lines, Array.from({ length: 4 }, () => ["files", `refused: ${FOLDER_REFUSED}`]));
		assert.equal(FOLDER_REFUSED, "Folders cannot go in yet. Send the files inside it.");
		assert.deepEqual(flow.runs.map((r) => [r.result, r.via]), [["refused", "target"], ["refused", "target"], ["refused", "target"], ["refused", "drop"]]);
		assert.equal(p.apk.runs.length, 0);
		assert.deepEqual(p.a.calls, []);
	} finally { p.restore(); }
});

test("drop: two apps show only Add to Download", () => {
	const p = targetPage();
	try {
		// While dragged the names are hidden: two file items show Add to Download alone.
		p.listeners.dragenter!(p.ev(["application/vnd.android.package-archive", ""], "other"));
		p.listeners.dragover!(p.ev(["application/vnd.android.package-archive", ""], "download"));
		assert.deepEqual(p.drags, [{ targets: DOWNLOAD_ONLY, at: null }, { targets: DOWNLOAD_ONLY, at: "download" }]);
		p.drop(["a.apk", "b.apk"], "download");
		assert.equal(p.drags.at(-1), null, "the drop ends the drag");
		assert.deepEqual(p.sent, [{ files: ["a.apk", "b.apk"], folders: 0, onTarget: true }]);
		// At the drop, the names say the same.
		assert.deepEqual(dropTargetsOf(["a.apk", "b.apk"]), DOWNLOAD_ONLY);
		// One app shows both.
		p.listeners.dragenter!(p.ev(["application/vnd.android.package-archive"], "other"));
		assert.deepEqual(p.drags.at(-1), { targets: BOTH, at: null });
		for (const n of ["a.apk", "b.apks", "c.xapk", "d.apkm"]) assert.deepEqual(dropTargetsOf([n]), BOTH, n);
	} finally { p.restore(); }
});

test("drop: an .aab or a saved phone's file shows Add to Download alone; outside a target an .aab still takes the install path", async () => {
	for (const n of ["app.aab", "Phone.wasmdroid"]) assert.deepEqual(dropTargetsOf([n]), DOWNLOAD_ONLY, n);
	const p = targetPage();
	try {
		p.drop(["app.aab"]);
		await ended(p);
		assert.deepEqual(p.apk.runs.map((r) => [r.file, r.via, r.result]), [["app.aab", "drop", "refused"]], "today's install path and its refusal");
		assert.deepEqual(p.sent, []);
	} finally { p.restore(); }
});

test("drag: over Files' drop area no stage target lights, and a drop there goes to Download, app files too", async () => {
	const p = targetPage();
	try {
		p.listeners.dragenter!(p.ev([""], "other"));
		p.listeners.dragover!(p.ev([""], "files"));
		p.listeners.dragover!(p.ev([""], "install"));
		p.listeners.dragover!(p.ev([""], "files"));
		assert.deepEqual(p.drags, [{ targets: BOTH, at: null }, { targets: BOTH, at: "install" }, { targets: BOTH, at: null }]);
		p.drop(["Etar.apk", "photo.jpg"], "files");
		await new Promise((r) => setTimeout(r, 10));
		assert.deepEqual(p.sent, [{ files: ["Etar.apk", "photo.jpg"], folders: 0, onTarget: true }]);
		assert.equal(p.apk.runs.length, 0);
		// android.ts tells Files' drop area apart from the stage's targets (DropTargets.tsx's data-drop).
		const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
		assert.match(src, /\n\ttargetAt: \(t\) => \{\n\t\tif \(!\(t instanceof Element\)\) return null;\n\t\tif \(t\.closest\("#files-drop"\)\) return "files";\n\t\tconst v = t\.closest\("\[data-drop\]"\)\?\.getAttribute\("data-drop"\);\n\t\treturn v === "install" \|\| v === "download" \? v : null;\n\t\},\n/);
		assert.ok(!src.includes("#files-portal"), "the portal takes no drop");
	} finally { p.restore(); }
});

test("apkInstall with files: the drag callbacks follow enter, over and drop; a drop closes at once", () => {
	const p = targetPage();
	try {
		p.listeners.dragenter!(p.ev([""], "other"));
		p.listeners.dragover!(p.ev([""], "download"));
		p.listeners.dragleave!(p.ev([""], "other"));
		assert.deepEqual(p.drags, [{ targets: BOTH, at: null }, { targets: BOTH, at: "download" }, null]);
		p.listeners.dragenter!(p.ev(["image/jpeg"], "other"));
		p.drop(["photo.jpg"]);
		assert.deepEqual(p.drags.slice(3), [{ targets: DOWNLOAD_ONLY, at: null }, null]);
	} finally { p.restore(); }
});

test("apkInstall: a photo picked with Install APK is still refused with REFUSE_UNKNOWN, with files set", async () => {
	const p = targetPage();
	try {
		p.pick(new File([new Uint8Array(4096)], "photo.jpg"));
		await waitFor(() => p.apk.runs.length === 1 && p.apk.runs[0]!.result !== "running", "the refusal");
		assert.equal(p.apk.runs[0]!.result, "refused");
		assert.equal(p.apk.runs[0]!.message, `photo.jpg: refused, ${REFUSE_UNKNOWN} See "Will my app work?"`);
		assert.deepEqual(p.sent, []);
	} finally { p.restore(); }
});

// ---- bundles: one install session ----

const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * seed + (i >> 8)) % 251);
const BASE = bytes(5000, 3), ARM64 = bytes(3000, 7), V7 = bytes(1000, 11), XXHDPI = bytes(2000, 13);
const apkmEntries = (arm64Size?: number): FixtureEntry[] => [
	{ name: "base.apk", data: BASE, method: 0 },
	{ name: "split_config.arm64_v8a.apk", data: ARM64, size: arm64Size },
	{ name: "split_config.armeabi_v7a.apk", data: V7 },
	{ name: "split_config.xxhdpi.apk", data: XXHDPI },
	{ name: "info.json", data: "{}" },
];
const apkm = (arm64Size?: number) => zipFile("app.apkm", apkmEntries(arm64Size));
const run = (f: File): ApkRun => ({ file: f.name, size: f.size, via: "drop", result: "running", at: 0 });
const textStream = (t: string) => new ReadableStream<Uint8Array>({ start(c) { if (t) c.enqueue(new TextEncoder().encode(t)); c.close(); } });
const epipe = () => Object.assign(new Error("write EPIPE"), { code: "EPIPE" });

interface Write { stdin: WritableStream<Uint8Array>; out: () => Promise<string>; code: number }
interface Over {
	/** The package the install makes (default org.test.app), the data disk's free 1K blocks, and a dd's exit code and stderr by file name. */
	installs?: string;
	free?: number;
	dd?: (name: string) => { code?: number; stderr?: string; hold?: Promise<void> } | undefined;
	/** An exec answer by its joined args (after `cmd`), else the default. */
	exec?: (a: string) => Promise<ExecResult> | undefined;
	/** An install-write's stdin, its answer and its exit code, by part name; `done` ends the write. */
	write?: (name: string, declared: string, done: () => void) => Partial<Write> | undefined;
}

/** A fake Android: the install session commands (answers as measured on Android 17), the package list, resolve and start. */
function android(o: Over = {}) {
	const calls: string[][] = [];
	const got: Record<string, Uint8Array[]> = {};
	const spawnOpts: object[] = [];
	const kills: string[] = [];
	const users: Array<number | undefined> = [];
	let lists = 0;
	const vm = {
		exec: (cmd: string, args: string[], opt?: { user?: number }) => {
			calls.push([cmd, ...args]);
			users.push(opt?.user);
			const a = args.join(" ");
			const over = o.exec?.(a);
			if (over) return over;
			if (a === "package list packages -f") return done(lists++ ? `package:/data/app/~~A1==/${o.installs ?? "org.test.app"}-B2==/base.apk=${o.installs ?? "org.test.app"}` : "");
			if (cmd === "df") return done(`Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/block/vdb 16337788 1234 ${o.free ?? 15000000} 1% /data\n`);
			if (cmd === "test") return done("", 1);
			if (cmd === "mkdir" || cmd === "mv" || cmd === "rm" || cmd === "rmdir" || cmd === "chown" || cmd === "chmod") return done("");
			if (a.startsWith("package list packages -U")) return done(`package:${args[4]} uid:10098\n`);
			if (a.startsWith("package install-create")) return done("Success: created install session [7]\n"); // D3
			if (a === "package install-commit 7") return done("Success\n");
			if (a === "package install-abandon 7") return done("Success\n");
			if (a.startsWith("package resolve-activity")) return done("priority=0\norg.test.app/.Main\n");
			if (a.startsWith("activity start-activity")) return done("Status: ok\nLaunchState: COLD\n");
			return done("", 1, `no ${cmd} ${a}`);
		},
		spawn: (cmd: string, args: string[], opt?: object) => {
			calls.push(["spawn", cmd, ...args]);
			users.push((opt as { user?: number } | undefined)?.user);
			if (cmd === "dd") {
				const name = args[0]!.slice(args[0]!.lastIndexOf("/") + 1);
				spawnOpts.push(opt!);
				const w = o.dd?.(name);
				const chunks = got[name] = [] as Uint8Array[];
				const stdin = new WritableStream<Uint8Array>({ write: (c) => void chunks.push(c) });
				return Promise.resolve({ stdin, stdout: textStream(""), stderr: textStream(w?.stderr ?? "0+1 records in\n"), ended: (w?.hold ?? Promise.resolve()).then(() => ({ type: "exit", code: w?.code ?? 0 })), kill: (s: string) => void kills.push(s) });
			}
			if (args[1] !== "install-write") {
				return Promise.resolve({ stdin: new WritableStream(), stdout: textStream("Success\n"), stderr: textStream(""), ended: Promise.resolve({ type: "exit", code: 0 }), kill: (s: string) => void kills.push(s) });
			}
			const name = args[5]!, declared = args[3]!;
			let finish = () => {};
			const finished = new Promise<void>((r) => { finish = r; });
			const w = o.write?.(name, declared, finish) ?? {};
			const chunks = got[name] = [] as Uint8Array[];
			const stdin = w.stdin ?? new WritableStream<Uint8Array>({ write: (c) => void chunks.push(c), close: finish, abort: finish });
			// D3: install-write answers Success with the DECLARED size, whatever came.
			const text = w.out ?? (async () => { await finished; return `Success: streamed ${declared} bytes\n`; });
			const code = w.code ?? 0;
			const out = new ReadableStream<Uint8Array>({ async start(c) { c.enqueue(new TextEncoder().encode(await text())); c.close(); } });
			return Promise.resolve({ stdin, stdout: out, stderr: textStream(""), ended: finished.then(() => ({ type: "exit", code })), kill: (s: string) => void kills.push(s) });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls, got, kills, users, spawnOpts };
}
const joined = (c: Uint8Array[]) => Buffer.concat(c);
const abandons = (calls: string[][]) => calls.filter((c) => c[2] === "install-abandon").length;

const planOf = async (f: File) => bundlePlan(f, await zipDirectory(f), "apkm");

test("installSession: create, one install-write per part with its bytes on stdin, commit", async () => {
	const a = android(), f = apkm(), plan = await planOf(f);
	const say: string[] = [];
	const r = run(f);
	assert.match(await installSession(a.vm, f, plan, r, (m) => say.push(m)), /^Success/m);
	assert.deepEqual(a.calls, [
		["cmd", "package", "install-create", "-r", "-g", "-S", "10000"],
		["spawn", "cmd", "package", "install-write", "-S", "5000", "7", "0-base.apk", "-"],
		["spawn", "cmd", "package", "install-write", "-S", "3000", "7", "1-split_config.arm64_v8a.apk", "-"],
		["spawn", "cmd", "package", "install-write", "-S", "2000", "7", "2-split_config.xxhdpi.apk", "-"],
		["cmd", "package", "install-commit", "7"],
	]);
	assert.deepEqual(Object.keys(a.got), ["0-base.apk", "1-split_config.arm64_v8a.apk", "2-split_config.xxhdpi.apk"]);
	assert.deepEqual(joined(a.got["0-base.apk"]!), Buffer.from(BASE));
	assert.deepEqual(joined(a.got["1-split_config.arm64_v8a.apk"]!), Buffer.from(ARM64), "the deflate part arrives inflated");
	assert.deepEqual(joined(a.got["2-split_config.xxhdpi.apk"]!), Buffer.from(XXHDPI));
	assert.ok(r.sending !== undefined && r.sent !== undefined && r.sent >= r.sending);
	assert.match(say[0]!, /^part 1 of 3 \(base\.apk\): sending 0\.0 of 0\.0 MiB to Android \(\d+\.\d s\)$/);
	assert.match(say.at(-1)!, /^sent 3 parts in \d+\.\d s; installing \(\d+\.\d s\)$/);
});

test("installSession: a part sent in several chunks says its whole size before the next part", async () => {
	const big = bytes(4 * 65536, 5);
	const f = zipFile("app.apkm", [{ name: "base.apk", data: big, method: 0 }, { name: "split_config.arm64_v8a.apk", data: ARM64 }, { name: "info.json", data: "{}" }]);
	const a = android(), plan = await planOf(f);
	const said: Array<[string, number | undefined]> = [];
	await installSession(a.vm, f, plan, run(f), (m, sent) => void said.push([m, sent]));
	const part1 = said.filter(([m]) => m.startsWith("part 1 of 2"));
	assert.ok(part1.length >= 2);
	assert.equal(part1.at(-1)![1], big.length, "the part's last line counts all its bytes");
	assert.equal(said.find(([m]) => m.startsWith("part 2 of 2"))![1], big.length, "the next part starts from there");
});

test("installSession: a write Android refuses ends the session with install-abandon, no commit", async () => {
	const a = android({ write: (name, _d, done) => name.startsWith("2-") ? { out: async () => { await new Promise((r) => setTimeout(r, 5)); done(); return "Failure [INSTALL_FAILED_INVALID_APK: Split lib was defined multiple times]\n"; }, code: 1 } : undefined });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), /^Error: Android refused this app: INSTALL_FAILED_INVALID_APK/);
	assert.deepEqual(a.calls.at(-1), ["cmd", "package", "install-abandon", "7"]);
	assert.ok(!a.calls.some((c) => c[2] === "install-commit"));
	assert.equal(abandons(a.calls), 1);
});

test("installSession: install-create answers Failure: rejected, no session to abandon", async () => {
	const a = android({ exec: (x) => x.startsWith("package install-create") ? done("Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]\n", 1) : undefined });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), /^Error: The phone has no room for this app\.$/);
	assert.equal(a.calls.length, 1);
});

test("installSession: install-create answers Success with no [N]: rejected, no abandon", async () => {
	const a = android({ exec: (x) => x.startsWith("package install-create") ? done("Success\n") : undefined });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), /^Error: Android gave no install session: Success$/);
	assert.equal(a.calls.length, 1);
});

test("installSession: a failed commit is Android's reason, and no abandon follows it", async () => {
	const a = android({ exec: (x) => x === "package install-commit 7" ? done("Failure [INSTALL_FAILED_OLDER_SDK: x]\n", 1) : undefined });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), { message: "This app needs a newer Android version." });
	assert.equal(abandons(a.calls), 0);
});

test("installSession: a part whose directory size is not what it inflates to is damaged, though Android said Success (D3)", async () => {
	const a = android(), f = apkm(3100);
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}),
		{ message: "the file is damaged: split_config.arm64_v8a.apk holds 3000 bytes, and its directory says 3100" });
	assert.equal(abandons(a.calls), 1);
	assert.ok(!a.calls.some((c) => c[2] === "install-commit"));
});

test("installSession: stdin that breaks with EPIPE gives Android's own reason; one abandon", async () => {
	const a = android({ write: (name, _d, done) => name.startsWith("0-") ? {
		stdin: new WritableStream({ write: () => { done(); return Promise.reject(epipe()); } }),
		out: async () => { await new Promise((r) => setTimeout(r, 5)); return "Failure [INSTALL_FAILED_INVALID_APK: x]\n"; }, code: 1,
	} : undefined });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), { message: "Android refused this app: INSTALL_FAILED_INVALID_APK: x." });
	assert.equal(abandons(a.calls), 1);
});

test("installSession: a write that takes no chunk for limitMs is killed, the session abandoned once", async () => {
	const a = android({ write: () => ({ stdin: new WritableStream({ write: () => new Promise(() => {}) }) }) });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}, 30), { message: "no progress from Android for 0.03 s; the install was stopped" });
	assert.deepEqual(a.kills, ["KILL"]);
	assert.equal(abandons(a.calls), 1);
});

/** apkInstall on a fake Android. */
function bundlePage(o: Over = {}, dataBlocks?: () => number | undefined) {
	const p = page(undefined, dataBlocks);
	const a = android(o);
	p.apk.ready(a.vm);
	const toasts = () => p.statuses.map(([k, v]) => toastFor(k, v)).filter((t) => t !== null);
	return { ...p, a, toasts };
}
/** Polls `cond` every 5 ms for up to 2 s; fails the test with `what` when the time is up. */
async function waitFor(cond: () => boolean, what: string) {
	for (let i = 0; i < 400; i++) {
		if (cond()) return;
		await new Promise((r) => setTimeout(r, 5));
	}
	assert.fail(`timed out after 2 s waiting for ${what}`);
}
/** Waits until every install the page started has ended (at least `n` runs). */
const ended = (p: { apk: { runs: ApkRun[] } }, n = 1) => waitFor(() => p.apk.runs.length >= n && p.apk.runs.every((r) => r.result !== "running"), `${n} install run(s) to end`);

test("apkInstall: an .apkm installs in one session and opens; the run records the parts and the CPU splits left out", async () => {
	const p = bundlePage(), f = apkm();
	p.pick(f);
	await ended(p);
	const r = p.apk.runs[0]!;
	assert.equal(r.result, "opened", JSON.stringify(r));
	assert.equal(r.format, "apkm");
	assert.deepEqual(r.parts, ["base.apk", "split_config.arm64_v8a.apk", "split_config.xxhdpi.apk"]);
	assert.deepEqual(r.left, ["split_config.armeabi_v7a.apk"]);
	const lines = p.statuses.filter(([k]) => k === "apk").map(([, v]) => v);
	const head = `app.apkm (${Math.ceil(f.size / 1024)} KiB): `;
	for (const [i, file] of [[1, "base.apk"], [2, "split_config.arm64_v8a.apk"], [3, "split_config.xxhdpi.apk"]] as const)
		assert.ok(lines.some((l) => l.startsWith(`${head}part ${i} of 3 (${file}): sending 0.0 of `)), `part ${i}`);
	assert.ok(lines.some((l) => /: sent 3 parts in \d+\.\d s; installing \(/.test(l)));
	assert.deepEqual(p.toasts().at(-1), { msg: "Installed and opened: org.test.app", stay: true });
});

test("apkInstall: installed(pkg) once Android installed the package, also when it does not open; not for a failed install", async () => {
	const got: string[] = [];
	const run = async (o: Over) => {
		const p = page(undefined, undefined, (pkg) => void got.push(pkg));
		p.apk.ready(android(o).vm);
		p.pick(apkm());
		await ended(p);
		return p.apk.runs[0]!.result;
	};
	assert.equal(await run({}), "opened");
	assert.deepEqual(got, ["org.test.app"]);
	assert.equal(await run({ exec: (x) => (x.startsWith("activity start-activity") ? done("Error: no window\n", 1) : undefined) }), "failed");
	assert.deepEqual(got, ["org.test.app", "org.test.app"], "installed, though it did not open");
	assert.equal(await run({ exec: (x) => (x === "package install-commit 7" ? done("Failure [INSTALL_FAILED_OLDER_SDK: x]\n", 1) : undefined) }), "failed");
	assert.equal(got.length, 2, "Android refused it: nothing installed");
});

test("apkInstall: an .aab is refused before any guest call, with the panel opened", async () => {
	const p = bundlePage();
	p.pick(zipFile("game.aab", [{ name: "BundleConfig.pb", data: "x" }, { name: "base/manifest/AndroidManifest.xml", data: "x" }]));
	await ended(p);
	assert.equal(p.apk.runs[0]!.result, "refused");
	assert.match(p.statuses.find(([k]) => k === "apk refused")![1], /^game\.aab: refused, /);
	assert.ok(p.statuses.find(([k]) => k === "apk refused")![1].startsWith(`game.aab: refused, ${REFUSE_AAB} See "Will my app work?" (at `));
	assert.equal(p.explained.n, 1);
	assert.deepEqual(p.a.calls, []);
});

test("apkInstall: an .apks that is no zip is refused as damaged, with no guest call", async () => {
	const p = bundlePage();
	p.pick(new File([new Uint8Array(4096)], "x.apks"));
	await ended(p);
	assert.equal(p.apk.runs[0]!.result, "refused");
	assert.equal(p.apk.runs[0]!.message, `x.apks: refused, ${damaged(NOT_ZIP)} See "Will my app work?"`);
	assert.deepEqual(p.a.calls, []);
});

test("apkInstall: a .apk the zip reader cannot read installs the plain way", async () => {
	const p = bundlePage();
	p.pick(new File([new Uint8Array(4096)], "Etar.apk"));
	await ended(p);
	assert.deepEqual(p.a.calls.find((c) => c[0] === "spawn")!.slice(2), ["package", "install", "-g", "-S", "4096"]);
	assert.equal(p.apk.runs[0]!.format, "apk");
	assert.equal(p.apk.runs[0]!.result, "opened");
});

test("apkInstall: a real APK, a part flagged as encrypted (Android ignores that), installs the plain way", async () => {
	const p = bundlePage();
	p.pick(zipFile("any.apk", [{ name: "AndroidManifest.xml", data: "x" }, { name: "classes.dex", data: "dex", flags: 1 }]));
	await ended(p);
	assert.deepEqual(p.a.calls.find((c) => c[0] === "spawn")!.slice(2, 4), ["package", "install"]);
	assert.equal(p.apk.runs[0]!.format, "apk");
	assert.equal(p.apk.runs[0]!.result, "opened");
});

// ---- .xapk: game data ----

const OBB1 = bytes(204800, 5), OBB2 = bytes(4096, 9);
const GAME = "com.example.game";
const MAIN = `main.12.${GAME}.obb`, PATCH = `patch.12.${GAME}.obb`;
const xapk = () => zipFile("game.xapk", [
	{ name: "manifest.json", data: JSON.stringify({ package_name: GAME, split_apks: [{ file: "base.apk", id: "base" }, { file: "config.arm64_v8a.apk", id: "config.arm64_v8a" }] }) },
	{ name: "base.apk", data: bytes(4096, 3), method: 0 },
	{ name: "config.arm64_v8a.apk", data: bytes(4096, 7), method: 0 },
	{ name: "config.xxhdpi.apk", data: bytes(4096, 13), method: 0 },
	{ name: `Android/obb/${GAME}/${MAIN}`, data: OBB1 },
	{ name: `Android/obb/${GAME}/${PATCH}`, data: OBB2, method: 0 },
]);
const gamePlan = async (f: File) => bundlePlan(f, await zipDirectory(f), "xapk");
const DIR = `${OBB_ROOT}/${GAME}`;
const STAGE_MAIN = `${OBB_STAGE}/${MAIN}`, STAGE_PATCH = `${OBB_STAGE}/${PATCH}`;

test("OBB_ROOT and OBB_USER: the data disk's path, written as root", () => {
	assert.equal(OBB_ROOT, "/data/media/0/Android/obb");
	assert.equal(OBB_USER, 0);
});

test("freeBytes: the data line's Available field times 1024, whatever its mount point; no numbers rejects", async () => {
	const a = android();
	assert.equal(await freeBytes(a.vm), 15000000 * 1024);
	assert.deepEqual(a.calls, [["df", "-k", "/data"]]);
	const { vm } = fakeVm(() => done("Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/wdb 4103904 37724 4066180 1% /mnt/androidwritable/0/emulated/0/Android/obb\n"));
	assert.equal(await freeBytes(vm), 4066180 * 1024);
	const { vm: bad } = fakeVm(() => done("df: /data: No such file or directory\n", 1));
	await assert.rejects(freeBytes(bad), /^Error: df -k \/data: df: \/data: No such file or directory$/);
	const { vm: head } = fakeVm(() => done("Filesystem 1K-blocks Used Available Use% Mounted on\n"));
	await assert.rejects(freeBytes(head), /^Error: df -k \/data: /);
});

test("apkInstall: an .xapk installs, then its OBB files are copied as root and handed to the app; then it opens", async () => {
	const p = bundlePage({ installs: GAME }), f = xapk();
	p.pick(f);
	await ended(p);
	const r = p.apk.runs[0]!;
	assert.equal(r.result, "opened", JSON.stringify(r));
	const c = p.a.calls;
	const at = (x: string[]) => c.findIndex((y) => y.join(" ") === x.join(" "));
	assert.deepEqual(c[0], ["df", "-k", "/data"]);
	assert.ok(at(["df", "-k", "/data"]) < at(["cmd", "package", "install-create", "-r", "-g", "-S", "8192"]));
	const tail = c.slice(c.findIndex((y) => y[2] === "install-commit") + 1).filter((y) => y[0] !== "cmd" || y[2] !== "list" || y[3] !== "packages" || y[4] === "-U");
	assert.deepEqual(tail.slice(0, 13), [
		["cmd", "package", "list", "packages", "-U", GAME],
		["rm", "-rf", OBB_STAGE],
		["mkdir", "-m", "700", OBB_STAGE],
		["spawn", "dd", `of=${STAGE_MAIN}`, "bs=1048576"],
		["spawn", "dd", `of=${STAGE_PATCH}`, "bs=1048576"],
		["chmod", "660", STAGE_MAIN, STAGE_PATCH],
		["chown", "10098:1079", STAGE_MAIN, STAGE_PATCH],
		["test", "-d", DIR],
		["mkdir", "-m", "2770", DIR],
		["chown", "-h", "10098:1079", DIR],
		["mv", "-T", STAGE_MAIN, `${DIR}/${MAIN}`],
		["mv", "-T", STAGE_PATCH, `${DIR}/${PATCH}`],
		["rm", "-rf", OBB_STAGE],
	]);
	assert.ok(!c.some((y) => y.includes("-R")), "no -R anywhere");
	assert.deepEqual(p.a.spawnOpts, [{ pty: false, user: 0 }, { pty: false, user: 0 }]);
	assert.deepEqual(joined(p.a.got[MAIN]!), Buffer.from(OBB1));
	assert.deepEqual(joined(p.a.got[PATCH]!), Buffer.from(OBB2));
	assert.equal(r.gameBytes, OBB1.length + OBB2.length);
	const lines = p.statuses.filter(([k]) => k === "apk").map(([, v]) => v);
	assert.ok(lines.some((l) => /: game data 2 of 2: \d+\.\d of \d+\.\d MiB \(/.test(l)));
	assert.equal(p.a.users[c.findIndex((y) => y[0] === "mkdir")], 0, "mkdir as root");
	assert.ok(c.findIndex((y) => y[0] === "chmod") < c.findIndex((y) => y[2] === "resolve-activity"), "the game data is in place before the app opens");
	assert.ok(!c.some((y) => y[2] === "uninstall"));
});

test("apkInstall: no room for the app and its game data is refused before install-create", async () => {
	const p = bundlePage({ installs: GAME, free: 1 }), f = xapk();
	p.pick(f);
	await ended(p);
	const r = p.apk.runs[0]!;
	assert.equal(r.result, "refused", JSON.stringify(r));
	assert.ok(r.message!.startsWith(`game.xapk: refused, ${gameNoRoom(8192 + OBB1.length + OBB2.length, 1024)} `));
	assert.deepEqual(p.a.calls, [["df", "-k", "/data"]]);
	assert.equal(p.explained.n, 1);
});

test("apkInstall: Android installs another package than the manifest names: failed, nothing written", async () => {
	const p = bundlePage({ installs: "com.other" }), f = xapk();
	p.pick(f);
	await ended(p);
	const r = p.apk.runs[0]!;
	assert.equal(r.result, "failed");
	assert.ok(r.message!.endsWith(`installed com.other, but its game data was not copied: the bundle's manifest.json names ${GAME}, and Android installed com.other`), r.message);
	assert.ok(!p.a.calls.some((y) => y[0] === "mkdir" || y[0] === "spawn" && y[1] === "dd" || y[2] === "install-abandon" || y[2] === "uninstall"));
});

test("apkInstall: the second dd fails: failed with its reason, the stage removed as root, nothing in the app's folder, the app kept", async () => {
	const p = bundlePage({ installs: GAME, dd: (n) => n === PATCH ? { code: 1, stderr: "dd: write error: No space left on device\n0+1 records in\n" } : undefined }), f = xapk();
	p.pick(f);
	await ended(p);
	const r = p.apk.runs[0]!;
	assert.equal(r.result, "failed");
	assert.ok(r.message!.endsWith(`installed ${GAME}, but its game data was not copied: ${PATCH}: dd: write error: No space left on device`), r.message);
	const c = p.a.calls;
	assert.deepEqual(c.at(-1), ["rm", "-rf", OBB_STAGE], "the stage removed");
	assert.equal(p.a.users[c.length - 1], 0);
	assert.ok(!c.some((y) => y[0] === "mv" || y[0] === "rmdir" || y[0] === "chown" && y[1] === "-h" || y[2] === "uninstall" || y[2] === "install-abandon"), "nothing reached the app's folder");
});

test("writeGameData: a stdin count that is not the entry's size fails", async () => {
	const a = android();
	const f = zipFile("g.xapk", [{ name: "manifest.json", data: JSON.stringify({ package_name: GAME }) }, { name: `${GAME}.apk`, data: "x" }, { name: `Android/obb/${GAME}/${MAIN}`, data: OBB2, size: 5000 }]);
	const plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}), { message: `${MAIN}: 4096 of 5000 bytes written` });
	assert.deepEqual(a.calls.filter((y) => y[0] === "rm"), [["rm", "-rf", OBB_STAGE], ["rm", "-rf", OBB_STAGE]], "the stage made fresh, and removed after the failure");
});

const gameFile = (obb: FixtureEntry["data"], size?: number) => zipFile("g.xapk", [{ name: "manifest.json", data: JSON.stringify({ package_name: GAME }) }, { name: `${GAME}.apk`, data: "x" }, { name: `Android/obb/${GAME}/${MAIN}`, data: obb, size }]);
const folderThere = (link: boolean) => (x: string) => x === `-d ${DIR}` ? done("") : x === `-L ${DIR}` ? done("", link ? 0 : 1) : undefined;

test("writeGameData: an existing folder is left as it is (no chown, no chmod, no mkdir): the files are renamed into it", async () => {
	const a = android({ exec: folderThere(false) }), f = xapk(), plan = await gamePlan(f);
	await writeGameData(a.vm, f, plan.game, GAME, run(f), () => {});
	assert.deepEqual(a.calls, [
		["cmd", "package", "list", "packages", "-U", GAME],
		["rm", "-rf", OBB_STAGE],
		["mkdir", "-m", "700", OBB_STAGE],
		["spawn", "dd", `of=${STAGE_MAIN}`, "bs=1048576"],
		["spawn", "dd", `of=${STAGE_PATCH}`, "bs=1048576"],
		["chmod", "660", STAGE_MAIN, STAGE_PATCH],
		["chown", "10098:1079", STAGE_MAIN, STAGE_PATCH],
		["test", "-d", DIR],
		["test", "-L", DIR],
		["mv", "-T", STAGE_MAIN, `${DIR}/${MAIN}`],
		["mv", "-T", STAGE_PATCH, `${DIR}/${PATCH}`],
		["rm", "-rf", OBB_STAGE],
	]);
	assert.ok(a.users.every((u) => u === 0), "every call as root");
});

test("writeGameData: an existing folder that is a link gets nothing, the stage is removed, and it throws", async () => {
	const a = android({ exec: folderThere(true) }), f = xapk(), plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}), { message: `the game data folder ${DIR} is a link` });
	assert.ok(!a.calls.some((y) => y[0] === "mv" || y[0] === "rmdir"));
	assert.deepEqual(a.calls.slice(-2), [["test", "-L", DIR], ["rm", "-rf", OBB_STAGE]]);
});

test("writeGameData: a mkdir that finds the folder there since the test goes on as with an existing folder", async () => {
	const a = android({ exec: (x) => x === `-m 2770 ${DIR}` ? done("", 1, "exists") : x === `-L ${DIR}` ? done("", 1) : undefined }), f = xapk(), plan = await gamePlan(f);
	await writeGameData(a.vm, f, plan.game, GAME, run(f), () => {});
	assert.ok(a.calls.some((y) => y[0] === "test" && y[1] === "-L") && a.calls.filter((y) => y[0] === "mv").length === 2);
	assert.ok(!a.calls.some((y) => y[0] === "chown" && y[1] === "-h" || y[0] === "rmdir"));
});

test("writeGameData: no user id for the package fails before anything is written", async () => {
	const a = android({ exec: (x) => x.startsWith("package list packages -U") ? done("") : undefined }), f = xapk(), plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}), /^Error: Android gave no user id for com\.example\.game: $/);
	assert.deepEqual(a.calls, [["cmd", "package", "list", "packages", "-U", GAME], ["rm", "-rf", OBB_STAGE]], "only the stage cleanup follows");
});

test("writeGameData: a failure after the first move removes the moved path, the stage and the folder this call made", async () => {
	const a = android({ exec: (x) => x === `-T ${STAGE_PATCH} ${DIR}/${PATCH}` ? done("", 1, "busy") : undefined }), f = xapk(), plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}), /^Error: mv -T .*: busy$/);
	assert.deepEqual(a.calls.slice(-3), [["rm", "-rf", OBB_STAGE], ["rm", "-f", `${DIR}/${MAIN}`], ["rmdir", DIR]]);
	const b = android({ exec: (x) => x === `-d ${DIR}` ? done("") : x === `-T ${STAGE_PATCH} ${DIR}/${PATCH}` ? done("", 1, "busy") : undefined });
	await assert.rejects(writeGameData(b.vm, f, plan.game, GAME, run(f), () => {}), /busy$/);
	assert.deepEqual(b.calls.slice(-2), [["rm", "-rf", OBB_STAGE], ["rm", "-f", `${DIR}/${MAIN}`]], "an existing folder is never removed");
});

test("writeGameData: a game file that inflates past its directory size stops the stream, kills dd and cleans up", async () => {
	const a = android(), f = gameFile(OBB2, 1000), plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}), { message: `the file is damaged: ${MAIN} holds more than the 1000 bytes its directory says` });
	assert.deepEqual(a.kills, ["KILL"]);
	assert.deepEqual(a.calls.slice(-1), [["rm", "-rf", OBB_STAGE]]);
});

test("installSession: a part that inflates past its directory size stops the stream, kills the write and abandons once", async () => {
	const a = android(), f = apkm(100);
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), { message: "the file is damaged: split_config.arm64_v8a.apk holds more than the 100 bytes its directory says" });
	assert.deepEqual(a.kills, ["KILL"]);
	assert.equal(abandons(a.calls), 1);
	assert.ok(!a.calls.some((c) => c[2] === "install-commit"));
});

test("installSession: a part whose local header is broken spawns no write, leaves no process, and the message names the file", async () => {
	const bytes = makeZip(apkmEntries());
	const dir = await zipDirectory(new File([bytes], "x"));
	bytes.fill(0xff, dir.find((x) => x.name === "base.apk")!.localOffset + 28, 2 + dir.find((x) => x.name === "base.apk")!.localOffset + 28); // its extra length runs past the file
	const f = new File([bytes], "app.apkm"), a = android();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), { message: "the file is damaged: base.apk: its zip directory is broken" });
	assert.ok(!a.calls.some((c) => c[0] === "spawn"), "no write was spawned");
	assert.deepEqual(a.kills, []);
	assert.equal(abandons(a.calls), 1);
});

test("installSession: a refused install-abandon, or one that rejects, is added to the error", async () => {
	const refuse = (name: string) => (n: string, _d: string, done: () => void) => n.startsWith("2-") ? { out: async () => { done(); return name; }, code: 1 } : undefined;
	const bad = "Failure [INSTALL_FAILED_INVALID_APK: x]\n";
	const f = apkm();
	const a = android({ write: refuse(bad), exec: (x) => x === "package install-abandon 7" ? done("", 1, "busy") : undefined });
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), { message: "Android refused this app: INSTALL_FAILED_INVALID_APK: x.; also: could not end install session 7: busy" });
	const b = android({ write: refuse(bad), exec: (x) => x === "package install-abandon 7" ? Promise.reject(new Error("gone")) : undefined });
	await assert.rejects(installSession(b.vm, f, await planOf(f), run(f), () => {}), { message: "Android refused this app: INSTALL_FAILED_INVALID_APK: x.; also: could not end install session 7: gone" });
});

test("installSession: a part that does not parse is a part of the bundle, not the file", async () => {
	const a = android({ write: (n, _d, done) => n.startsWith("1-") ? { out: async () => { done(); return "Failure [INSTALL_PARSE_FAILED_NOT_APK: x]\n"; }, code: 1 } : undefined });
	const f = apkm();
	await assert.rejects(installSession(a.vm, f, await planOf(f), run(f), () => {}), { message: "A part of this bundle is not a complete, signed APK." });
	const b = android({ exec: (x) => x === "package install-commit 7" ? done("Failure [INSTALL_PARSE_FAILED_NO_CERTIFICATES: none]\n", 1) : undefined });
	await assert.rejects(installSession(b.vm, f, await planOf(f), run(f), () => {}), { message: "A part of this bundle is not a complete, signed APK." });
});

test("writeGameData: a failed rm and a failed rmdir are added to the error", async () => {
	const a = android({ exec: (x) => x === `-T ${STAGE_PATCH} ${DIR}/${PATCH}` ? done("", 1, "busy") : x.startsWith("-f ") ? done("", 1, "read-only") : x === DIR ? done("", 1, "gone") : undefined });
	const f = xapk(), plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}), (e: Error) =>
		e.message.startsWith("mv -T ") && e.message.includes("; also: could not remove the game data: read-only") && e.message.endsWith(`; also: could not remove the folder ${DIR}: gone`));
});

test("writeGameData: no progress for limitMs ends it, kills dd, removes the stage", async () => {
	const a = android({ dd: () => ({ hold: new Promise<void>(() => {}) }) }), f = xapk(), plan = await gamePlan(f);
	await assert.rejects(writeGameData(a.vm, f, plan.game, GAME, run(f), () => {}, 30), { message: "no progress from Android for 0.03 s; the copy was stopped" });
	assert.deepEqual(a.kills, ["KILL"]);
	assert.deepEqual(a.calls.filter((y) => y[0] === "rm").at(-1), ["rm", "-rf", OBB_STAGE]);
});

test("installing() names the file while a game-data dd runs", async () => {
	let release = () => {};
	const hold = new Promise<void>((r) => { release = r; });
	const p = bundlePage({ installs: GAME, dd: (n) => n === MAIN ? { hold } : undefined });
	p.pick(xapk());
	await waitFor(() => p.a.calls.some((c) => c[0] === "spawn" && c[1] === "dd"), "the dd to start");
	assert.equal(p.apk.installing(), "game.xapk");
	release();
	await ended(p);
	assert.equal(p.apk.runs[0]!.result, "opened");
	assert.equal(p.apk.installing(), undefined);
});

test("apkInstall: a file that is no zip and names no app file is refused as unknown, with no guest call", async () => {
	const p = bundlePage();
	p.pick(new File([new Uint8Array(4096)], "photo.jpg"));
	await ended(p);
	assert.equal(p.apk.runs[0]!.result, "refused");
	assert.equal(p.apk.runs[0]!.message, `photo.jpg: refused, ${REFUSE_UNKNOWN} See "Will my app work?"`);
	assert.deepEqual(p.a.calls, []);
});

// ---- the save-room line ----

test("saveRoomAfter: the save image of the blocks now plus the install's bytes", () => {
	assert.equal(saveRoomAfter(0, 0), 24);
	assert.equal(saveRoomAfter(10, 4097), 24 + 12 * 4104);
});

const roomLines = (p: { statuses: Array<[string, string]> }) => p.statuses.filter(([k]) => k === "apk room");

test("apkInstall: a plain .apk that passes the save limit says so before any guest call, and installs on", async () => {
	let callsThen = -1;
	const p: ReturnType<typeof bundlePage> = bundlePage({}, () => (callsThen = p.a.calls.length, 261_632));
	p.pick(apkFile("Etar.apk"));
	await ended(p);
	const r = p.apk.runs[0]!;
	assert.equal(callsThen, 0, "no guest call before the count is read");
	assert.deepEqual(roomLines(p), [["apk room", saveRoomLost(saveRoomAfter(261_632, 4096), 1024 ** 3)]]);
	assert.match(roomLines(p)[0]![1], /Remove the app to save again\.$/);
	assert.equal(r.saveRoom, saveRoomAfter(261_632, 4096));
	assert.ok(p.statuses.some(([k, v]) => k === "apk" && v.includes("installed")), "the install goes on");
	assert.notEqual(r.result, "refused");
});

test("apkInstall: room left, an unknown count or no counter: no apk room line", async () => {
	for (const d of [() => 1000, () => undefined, undefined]) {
		const p = bundlePage({}, d);
		p.pick(apkFile("Etar.apk"));
		await ended(p);
		assert.deepEqual(roomLines(p), []);
		assert.equal(p.apk.runs[0]!.saveRoom, undefined);
	}
});

test("apkInstall: a bundle's parts alone fit, with its game data they pass the limit: one apk room line", async () => {
	const p = bundlePage({ installs: GAME }, () => 261_600);
	p.pick(xapk());
	await ended(p);
	assert.equal(roomLines(p).length, 1);
	assert.equal(p.apk.runs[0]!.saveRoom, saveRoomAfter(261_600, 8192 + OBB1.length + OBB2.length));
	const q = bundlePage({ installs: GAME }, () => 261_000);
	q.pick(xapk());
	await ended(q);
	assert.deepEqual(roomLines(q), []);
});

test("android.ts wires dataBlocks to the data disk's overlayBlocks", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.ok(src.includes("dataBlocks:") && src.includes("overlayBlocks"));
});

test("apkInstall: a bundle refused for no room leaves no apk room line", async () => {
	const p = bundlePage({ installs: GAME, free: 1 }, () => 261_600);
	p.pick(xapk());
	await ended(p);
	assert.equal(p.apk.runs[0]!.result, "refused");
	assert.deepEqual(roomLines(p), []);
	assert.deepEqual(p.cleared, ["apk"], "the line was never written, so only the apk line goes");
	assert.equal(p.apk.runs[0]!.saveRoom, undefined);
});

test("apkInstall: an install that failed before it ended removes the apk room line", async () => {
	const p = bundlePage({ exec: (x) => x === "package install-commit 7" ? done("Failure [INSTALL_FAILED_OLDER_SDK: x]\n", 1) : undefined }, () => 261_632);
	p.pick(apkm());
	await ended(p);
	assert.equal(p.apk.runs[0]!.result, "failed");
	assert.equal(roomLines(p).length, 1, "it was said while the install ran");
	assert.deepEqual(p.cleared, ["apk room"]);
	assert.equal(p.apk.runs[0]!.saveRoom, undefined);
});

test("apkInstall: a phone already over the limit gets the line without 'Remove the app to save again.'", async () => {
	const p = bundlePage({}, () => 290_000);
	p.pick(apkFile("Etar.apk"));
	await ended(p);
	const [[, text]] = roomLines(p) as [[string, string]];
	assert.equal(text, saveRoomLost(saveRoomAfter(290_000, 4096), 1024 ** 3, false));
	assert.ok(!text.includes("Remove the app"));
	assert.ok(text.endsWith("a save holds at most 1.1 GB."));
});

test("apkInstall: a refused file clears the stale apk line, and keeps an earlier run's apk room line", async () => {
	let blocks = 261_632;
	const p = bundlePage({}, () => blocks);
	p.pick(apkFile("Etar.apk"));
	await ended(p);
	assert.equal(roomLines(p).length, 1);
	blocks = 1000;
	p.pick(zipFile("game.aab", [{ name: "BundleConfig.pb", data: "x" }, { name: "base/manifest/AndroidManifest.xml", data: "x" }]));
	await ended(p, 2);
	assert.equal(p.apk.runs[1]!.result, "refused");
	assert.deepEqual(p.cleared, ["apk"], "the apk line goes, the room line of the first run stays");
});

test("installSession: one part is 'sent 1 part in', several are 'parts'", async () => {
	const one = zipFile("one.apkm", [{ name: "base.apk", data: BASE, method: 0 }, { name: "info.json", data: "{}" }]);
	const say: string[] = [];
	await installSession(android().vm, one, await planOf(one), run(one), (m) => say.push(m));
	assert.match(say.at(-1)!, /^sent 1 part in \d+\.\d s; installing/);
});

/** A machine for a plain APK install of ws.xsoh.etar that opens. */
function etarVm() {
	let lists = 0;
	const before = "package:/system/app/Calculator/Calculator.apk=org.fossify.math";
	const fake = fakeVm((cmd, args) => {
		const a = args.join(" ");
		if (a === "package list packages -f") return done(lists++ ? `${before}\npackage:/data/app/~~A1==/ws.xsoh.etar-B2==/base.apk=ws.xsoh.etar` : before);
		if (a.startsWith("package resolve-activity")) return done("priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=false\nws.xsoh.etar/.AllInOneActivity\n");
		if (a.startsWith("activity start-activity")) return done("Starting: Intent { act=android.intent.action.MAIN }\nStatus: ok\nLaunchState: COLD\nTotalTime: 640\n");
		return done("", 1, `no ${cmd} ${a}`);
	});
	(fake.vm as unknown as { spawn: unknown }).spawn = installs();
	return fake;
}

test("apk: installFile runs a drop's checks and gives the package it made", async () => {
	const p = page();
	const { vm, calls } = etarVm();
	p.apk.ready(vm);
	const r = await p.apk.installFile(apkFile("Etar.apk"));
	assert.equal(r.result, "opened", JSON.stringify(r));
	assert.equal(r.pkg, "ws.xsoh.etar");
	assert.equal(r.activity, "ws.xsoh.etar/.AllInOneActivity");
	assert.ok(calls.some((c) => c.join(" ") === "cmd package list packages -f"));
	// A second file while one runs is refused as busy, with no command; so is a file the checks refuse.
	const q = page();
	q.apk.ready(fakeVm(() => new Promise<ExecResult>(() => {})).vm);
	void q.apk.installFile(apkFile("A.apk"));
	const busy = await q.apk.installFile(apkFile("B.apk"));
	assert.equal(busy.result, "refused");
	assert.equal(busy.busy, true);
	const z = page();
	const zc = fakeVm(() => done(""));
	z.apk.ready(zc.vm);
	const odd = await z.apk.installFile(new File([new Uint8Array(10)], "photo.png"));
	assert.equal(odd.result, "refused");
	assert.equal(odd.busy, undefined);
	assert.deepEqual(zc.calls, []);
});

test("apk: a drop's launch and launchActivity send the same argument list", async () => {
	const p = page();
	const a = etarVm();
	p.apk.ready(a.vm);
	await p.apk.installFile(apkFile("Etar.apk"));
	const b = etarVm();
	const r = await p.apk.launchActivity(b.vm, "ws.xsoh.etar");
	assert.deepEqual(r, { activity: "ws.xsoh.etar/.AllInOneActivity", ms: 640, state: "COLD" });
	const tail = (c: string[][]) => c.filter((x) => x[1] === "package" && x[2] === "resolve-activity" || x[1] === "activity");
	assert.deepEqual(tail(b.calls), tail(a.calls));
	assert.equal(tail(a.calls).length, 2);
});
