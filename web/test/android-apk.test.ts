// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's APK install (src/android-apk.ts) without a DOM or a kernel: the code paths read
// from `cmd package list packages -f` (codePaths), Android's reason from `cmd package install`'s output
// (androidReason), the installs the page refuses before any guest command (apkInstall: one at a time, and none
// while the page is busy), and what the page's Install APK button is told while one runs (setBusy), against a fake
// machine and fake page elements; and the toasts the page shows for the status lines a run writes (android-view.ts
// toastFor reads their texts).
//
//   node --test web/test/android-apk.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { androidReason, apkInstall, bundleRefusal, codePaths, plainReason } from "../src/android-apk.ts";
import { toastFor } from "../src/android-view.ts";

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

/** apkInstall on fake page elements: `pick(file)` is a file picked with Install APK; `busy` what setBusy was told. */
function page(busy?: () => string | undefined) {
	(globalThis as { document?: unknown }).document ??= { addEventListener: () => {} };
	const statuses: Array<[string, string]> = [];
	let change: (() => void) | undefined;
	const input = { files: null as unknown, value: "", click: () => {}, addEventListener: (t: string, f: () => void) => { if (t === "change") change = f; } };
	const zone = { contains: () => false, classList: { toggle: () => {}, remove: () => {} } };
	const told: Array<[boolean, string]> = [];
	const apk = apkInstall({
		zone: zone as unknown as HTMLElement, setBusy: (b, label) => void told.push([b, label]), input: input as unknown as HTMLInputElement,
		status: (k, v) => statuses.push([k, v]), log: () => {}, busy,
	});
	const pick = (f: File) => {
		input.files = [f];
		change!();
	};
	return { apk, statuses, pick, busy: told };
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

const SPLIT = "This file is not a complete, signed APK. Split bundles (.apks, .xapk, .aab) do not work.";
test("plainReason: one plain sentence per Android reason", () => {
	const cases: [string, string][] = [
		["INSTALL_FAILED_NO_MATCHING_ABIS: Failed to extract native libraries, res=-113", "This app has no version for 64-bit ARM phones."],
		["INSTALL_FAILED_MISSING_SHARED_LIBRARY: Package requires unavailable shared library x", "This app needs a system library this phone does not have (often Google Play services)."],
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

test("bundleRefusal: split bundles by name, any case; an apk passes", () => {
	for (const n of ["game.xapk", "a.APKS", "b.Aab"]) assert.equal(bundleRefusal(n), SPLIT);
	assert.equal(bundleRefusal("app.apk"), null);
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
			zone: zone as unknown as HTMLElement, setBusy: () => {}, input: input as unknown as HTMLInputElement, status: (k, v) => void statuses.push([k, v]), log: () => {},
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
