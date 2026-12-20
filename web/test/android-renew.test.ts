// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the fresh IDs of a phone restored from wasmdroid's saved phones (src/android-renew.ts): the new
// values from the page's randomness, the one root command that sets them, its place before the restore's scanout wake
// and network renewal, and LineageOS's stats turned off after a fresh boot, against a fake machine; android.ts's
// wiring read as text. No test prints an ID.
//
//   node --test web/test/android-renew.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { NETWORK_RENEW, RESTORE_WAKE, SCANOUT_WAKE } from "../src/android-manifest.ts";
import { IDS_MS, STATS_OFF_SH, idStep, newAndroidId, newStableSecret, renewFor, renewIds, renewIdsSh, restoreWake, statsOff } from "../src/android-renew.ts";

/**
 * A fake machine: each exec() is answered by `answer` (never, when it returns undefined; a rejection, when it returns
 * an Error); its calls are recorded (a `sh -c` call by its script).
 */
function fakeVm(answer: (cmd: string, n: number) => Partial<ExecResult> | Error | undefined) {
	const calls: Array<{ cmd: string; signal?: AbortSignal }> = [];
	const vm = {
		exec(file: string, args: string[], opts?: { signal?: AbortSignal }) {
			const cmd = file === "sh" ? args[1]! : [file, ...args].join(" ");
			calls.push({ cmd, signal: opts?.signal });
			const a = answer(cmd, calls.length);
			if (a instanceof Error) return Promise.reject(a);
			if (!a) return new Promise<never>((_, reject) => opts?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
			return Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls };
}

/** The ID step's command, told apart from the wake's and the renewal's. */
const isIds = (cmd: string) => cmd.includes("settings put secure android_id ");
/** Randomness that gives `bytes` in turn (each call takes the next ones). */
const fixed = (bytes: number[]) => {
	let at = 0;
	return (a: Uint8Array) => {
		for (let i = 0; i < a.length; i++) a[i] = bytes[at++ % bytes.length]!;
		return a;
	};
};
const ID = "0123456789abcdef", SECRET = "fe01:0db8:85a3:0042:1000:8a2e:0370:7334";
const SECRET_RE = /^[0-9a-f]{4}(?::[0-9a-f]{4}){7}$/;
/** The scanout wake's limits, short: the ID step takes its tries and pause from them. */
const WAKE_FAST = { wakeMs: 200, renewMs: 200, tries: 3, pauseMs: 10 };
const kinds = (calls: Array<{ cmd: string }>) => calls.map((c) => (isIds(c.cmd) ? "ids" : c.cmd));
/** android.ts as text, and a function of it from its header to its end. */
const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
const bodyOf = (from: string) => {
	const at = page.indexOf(from);
	assert.ok(at >= 0, from);
	return page.slice(at, page.indexOf("\n}\n", at));
};

test("newAndroidId: 16 lowercase hex from the page's randomness", (t) => {
	const asked: number[] = [];
	assert.equal(newAndroidId((a) => { asked.push(a.length); return fixed([0x00, 0x1f, 0xa0, 0xff, 0x10, 0x02, 0x9c, 0x7e])(a); }), "001fa0ff10029c7e");
	assert.deepEqual(asked, [8], "8 bytes, once");
	// By default the page's crypto.getRandomValues.
	const mocked = t.mock.method(globalThis.crypto, "getRandomValues", <T extends ArrayBufferView | null>(a: T): T => {
		(a as unknown as Uint8Array).fill(0xab);
		return a;
	});
	assert.equal(newAndroidId(), "abababababababab");
	assert.equal(mocked.mock.callCount(), 1);
	mocked.mock.restore();
	const a = newAndroidId(), b = newAndroidId();
	assert.match(a, /^[0-9a-f]{16}$/);
	assert.notEqual(a, b);
});

test("newStableSecret: eight groups, never all zero", (t) => {
	const bytes = Array.from({ length: 16 }, (_, i) => i);
	let calls = 0;
	const zeroFirst = (a: Uint8Array) => (calls++ === 0 ? a.fill(0) : fixed(bytes)(a));
	assert.equal(newStableSecret(zeroFirst), "0001:0203:0405:0607:0809:0a0b:0c0d:0e0f");
	assert.equal(calls, 2, "an all-zero draw is drawn again");
	const mocked = t.mock.method(globalThis.crypto, "getRandomValues", <T extends ArrayBufferView | null>(a: T): T => {
		(a as unknown as Uint8Array).fill(0x5c);
		return a;
	});
	assert.equal(newStableSecret(), "5c5c:5c5c:5c5c:5c5c:5c5c:5c5c:5c5c:5c5c");
	assert.equal(mocked.mock.callCount(), 1);
	mocked.mock.restore();
	const s = newStableSecret();
	assert.match(s, SECRET_RE);
	assert.equal(s.length, 39, "the kernel file's own form");
	assert.notEqual(s, newStableSecret());
});

test("renewIdsSh: holds only the hex id and the address it was given", () => {
	const shape = (id: string, secret: string) => renewIdsSh(id, secret).split(id).join("<id>").split(secret).join("<secret>");
	const sh = shape(ID, SECRET);
	assert.equal(sh, shape("fedcba9876543210", "0000:0000:0000:0000:0000:0000:0000:0001"), "the rest of the command is constant");
	assert.equal(sh.split("<id>").length - 1, 1);
	assert.equal(sh.split("<secret>").length - 1, 2);
	assert.ok(!/[0-9a-f]{8}|[0-9a-f]{1,4}:[0-9a-f]{1,4}:/i.test(sh), "no other id or address in it");
	// The commands as measured on 15 and 17: android_id, the secret, microG's serial, in that order.
	const rows = [
		"settings put secure android_id <id>",
		"setprop persist.netd.stable_secret <secret>",
		"echo <secret> 2>/dev/null > /proc/sys/net/ipv6/conf/eth0/stable_secret",
		"am force-stop com.google.android.gms",
		"sed -i '/name=\"device_profile_serial\"/d' /data/data/com.google.android.gms/shared_prefs/com.google.android.gms_preferences.xml",
	];
	let at = -1;
	for (const r of rows) {
		const i = sh.indexOf(r);
		assert.ok(i > at, r);
		at = i;
	}
	// A value of another form is refused, and the refusal does not repeat it.
	for (const [id, secret] of [["0123456789ABCDEF", SECRET], [`${ID}; reboot`, SECRET], ["0123456789abcde", SECRET], [ID, "::1"], [ID, `${SECRET} `], [ID, SECRET.toUpperCase()]] as const)
		assert.throws(() => renewIdsSh(id, secret), (e: unknown) => e instanceof RangeError && !e.message.includes(id) && !e.message.includes(secret));
});

test("renewFor: a set's restore renews; a continue, a loaded file, a received share and a fresh boot do not", () => {
	assert.equal(renewFor("set"), true);
	for (const from of ["saved", "file", "share", "fresh"] as const) assert.equal(renewFor(from), false, from);
});

test("restoreWake: with renew, the ID step runs before SCANOUT_WAKE and NETWORK_RENEW", async () => {
	assert.equal(IDS_MS, 5000);
	const order: string[] = [];
	const on = fakeVm((cmd) => { order.push(isIds(cmd) ? "ids" : cmd); return {}; });
	const r = await restoreWake(on.vm, {
		renew: true, network: true,
		renewed: (why, ms, tries) => order.push(`renewed "${why}" ${typeof ms} ${tries}`),
		woke: (why) => order.push(`woke "${why}"`),
	});
	assert.deepEqual(r, { wake: "", network: "", ids: "" });
	assert.deepEqual(order, ["ids", 'renewed "" number 1', SCANOUT_WAKE, 'woke ""', NETWORK_RENEW], "the IDs, then the wake, then the link bounce");
	assert.equal(on.calls.filter((c) => isIds(c.cmd)).length, 1, "one command");
	// Without renew (a continue, a loaded file, a received share): the wake and the renewal only, as before.
	const kept = fakeVm(() => ({}));
	let told = false;
	assert.deepEqual(await restoreWake(kept.vm, { renew: false, network: true, renewed: () => (told = true) }), { wake: "", network: "", ids: "" });
	assert.deepEqual(kept.calls.map((c) => c.cmd), [SCANOUT_WAKE, NETWORK_RENEW]);
	assert.equal(told, false);
	// Without a network: the IDs, then the wake.
	const bare = fakeVm(() => ({}));
	assert.deepEqual(await restoreWake(bare.vm, { renew: true, network: false }), { wake: "", network: "", ids: "" });
	assert.deepEqual(bare.calls.map((c) => (isIds(c.cmd) ? "ids" : c.cmd)), ["ids", SCANOUT_WAKE]);
});

test("restoreWake: a failed or late ID renewal still runs the scanout wake and the network renewal", async () => {
	// The ID step gets the scanout wake's tries and pause.
	assert.deepEqual([RESTORE_WAKE.tries, RESTORE_WAKE.pauseMs], [3, 2000]);
	const failed = fakeVm((cmd) => (isIds(cmd) ? { exitCode: 1, stderr: "not renewed: netd eth0\n" } : {}));
	const told: string[] = [];
	const r = await restoreWake(failed.vm, { renew: true, network: true, renewed: (why, _ms, tries) => told.push(`${why} / ${tries}`) }, { idsMs: 200, wake: WAKE_FAST });
	assert.deepEqual(r, { wake: "", network: "", ids: "the IDs were not renewed (netd, eth0)" });
	assert.deepEqual(told, ["the IDs were not renewed (netd, eth0) / 3"], "told once, after the last try");
	assert.deepEqual(kinds(failed.calls), ["ids", "ids", "ids", SCANOUT_WAKE, NETWORK_RENEW], "three tries, then the wake and the renewal");
	assert.equal(new Set(failed.calls.slice(0, 3).map((c) => c.cmd)).size, 1, "the same values on every try");
	const two = fakeVm((cmd) => (isIds(cmd) ? { exitCode: 1 } : {}));
	await restoreWake(two.vm, { renew: true, network: false }, { idsMs: 200, wake: { ...WAKE_FAST, tries: 2 } });
	assert.deepEqual(kinds(two.calls), ["ids", "ids", SCANOUT_WAKE], "the wake's count of tries");
	const late = fakeVm((cmd) => (isIds(cmd) ? undefined : {}));
	const t0 = performance.now();
	const l = await restoreWake(late.vm, { renew: true, network: true }, { idsMs: 50, wake: WAKE_FAST });
	assert.deepEqual(l, { wake: "", network: "", ids: "the IDs were not renewed: no answer within 0.05 s" });
	assert.ok(performance.now() - t0 < 6000, "the limits, not more");
	assert.ok(late.calls.slice(0, 3).every((c) => c.signal?.aborted), "each try's shell is killed at its limit");
	assert.deepEqual(kinds(late.calls), ["ids", "ids", "ids", SCANOUT_WAKE, NETWORK_RENEW]);
	const broken = fakeVm((cmd) => (isIds(cmd) ? new Error("kwtty: the connection failed") : {}));
	assert.deepEqual(await restoreWake(broken.vm, { renew: true, network: true }, { idsMs: 200, wake: WAKE_FAST }),
		{ wake: "", network: "", ids: "the IDs were not renewed: kwtty: the connection failed" });
	assert.deepEqual(kinds(broken.calls), ["ids", "ids", "ids", SCANOUT_WAKE, NETWORK_RENEW]);
});

test("restoreWake: a first try that fails and a second that succeeds use the same values", async () => {
	const once = fakeVm((cmd, n) => (isIds(cmd) && n === 1 ? { exitCode: 1, stderr: "not renewed: android_id\n" } : {}));
	const step = idStep();
	const told: Array<[string, number]> = [];
	const r = await restoreWake(once.vm, { renew: true, network: true, step, renewed: (why, _ms, tries) => told.push([why, tries]) }, { idsMs: 200, wake: WAKE_FAST });
	assert.deepEqual(r, { wake: "", network: "", ids: "" });
	assert.deepEqual(told, [["", 2]], "ok on the second try");
	assert.deepEqual(kinds(once.calls), ["ids", "ids", SCANOUT_WAKE, NETWORK_RENEW]);
	assert.equal(once.calls[0]!.cmd, once.calls[1]!.cmd, "one id and one secret, sent twice");
	assert.equal(step.done, true);
	// A step that has set its IDs runs nothing again.
	assert.equal(await step.run(once.vm), "");
	assert.equal(once.calls.length, 4);
});

test("a save after three failed tries runs the ID step first: the same values, one try, no wake and no network renewal", async () => {
	let up = false;
	const vm = fakeVm((cmd) => (isIds(cmd) && !up ? { exitCode: 1, stderr: "not renewed: netd\n" } : {}));
	const step = idStep();
	assert.equal((await restoreWake(vm.vm, { renew: true, network: true, step }, { idsMs: 200, wake: WAKE_FAST })).ids, "the IDs were not renewed (netd)");
	assert.equal(step.done, false);
	const tried = vm.calls[0]!.cmd, before = vm.calls.length;
	// Still failing: the save's run says why, and stays owed.
	assert.equal(await step.run(vm.vm), "the IDs were not renewed (netd)");
	up = true;
	assert.equal(await step.run(vm.vm), "");
	assert.deepEqual(vm.calls.slice(before).map((c) => c.cmd), [tried, tried], "the restore's command, once per save");
	assert.equal(step.done, true);
	// android.ts: every save (Save snapshot, Save my phone and its copy, Download, Share) waits for the wake's tweaks,
	// then runs what the restore still owes, before its snapshot.
	const wait = bodyOf("async function waitForTweaks(");
	assert.match(wait, /\tawait tweaks\.done;\n\tawait renewOwed\(\);$/);
	assert.equal(page.split("await waitForTweaks();").length - 1, 3);
	const owed = bodyOf("async function renewOwed(");
	assert.match(owed, /const why = await owed\.step\.run\(owed\.vm\);/);
	assert.match(owed, /\} else \{\n\t\tidsOwed = null;/);
	assert.ok(!/restoreWake|wakeAfterRestore|NETWORK_RENEW|SCANOUT_WAKE/.test(owed), "no wake and no link bounce");
	const wake = bodyOf("async function wakeRestored(");
	assert.match(wake, /\n\tconst step = from\.renew \? idStep\(\) : undefined;\n\tidsOwed = null;\n/);
	assert.match(wake, /\n\t\t\tif \(why && step\) idsOwed = \{ vm, step \};\n/);
	assert.equal(page.match(/idsOwed = \{/g)?.length, 1, "owed only by a restore whose tries all failed");
});

test("renewIdsSh: a missing microG prefs file or eth0 is no failure; a refused part is named, its value never printed", { skip: process.platform === "win32" }, (t) => {
	const PREFS = "/data/data/com.google.android.gms/shared_prefs/com.google.android.gms_preferences.xml";
	const ETH0 = "/proc/sys/net/ipv6/conf/eth0/stable_secret";
	const sh = renewIdsSh(ID, SECRET);
	assert.ok(sh.includes(`[ ! -f ${PREFS} ] || sed -i '/name="device_profile_serial"/d' ${PREFS} 2>/dev/null || w="$w serial"`), "microG's prefs");
	assert.ok(sh.includes(`[ ! -e ${ETH0} ] || echo ${SECRET} 2>/dev/null > ${ETH0} || w="$w eth0"`), "eth0's secret");
	// The script runs in this computer's sh with the guest's two paths moved into a folder of its own and the Android
	// programs stubbed: nothing of the computer's is written.
	const dir = mkdtempSync(path.join(tmpdir(), "renew-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const prefs = `${dir}/gms.xml`, eth0 = `${dir}/stable_secret`;
	const local = sh.split(PREFS).join(prefs).split(ETH0).join(eth0);
	assert.ok(!local.includes(PREFS) && !local.includes(ETH0));
	mkdirSync(`${dir}/bin`);
	// settings, setprop and am fail when FAIL_<name> is set, printing their arguments as Android's setprop does.
	for (const n of ["settings", "setprop", "am"])
		writeFileSync(`${dir}/bin/${n}`, `#!/bin/sh\n[ "\${FAIL_${n}:-0}" = 0 ] || { echo "Failed to set: $*" >&2; echo "$*"; exit 1; }\n`, { mode: 0o755 });
	// toybox's `sed -i '/re/d' FILE` for this one expression.
	writeFileSync(`${dir}/bin/sed`, '#!/bin/sh\n[ "$1" = -i ] && [ -f "$3" ] || exit 2\ngrep -v device_profile_serial "$3" > "$3.new" && mv "$3.new" "$3"\n', { mode: 0o755 });
	const run = (env: Record<string, string> = {}) => spawnSync("/bin/sh", ["-c", local], { env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, ...env }, encoding: "utf8" });
	let r = run();
	assert.equal(r.status, 0, "neither file: ok");
	assert.equal(r.stdout + r.stderr, "");
	writeFileSync(prefs, '<map>\n    <string name="device_profile_serial">x</string>\n    <string name="device_profile">auto</string>\n</map>\n');
	writeFileSync(eth0, "");
	r = run();
	assert.equal(r.status, 0, "both files: ok");
	assert.equal(readFileSync(eth0, "utf8"), `${SECRET}\n`);
	const xml = readFileSync(prefs, "utf8");
	assert.ok(!xml.includes("device_profile_serial") && xml.includes('name="device_profile"'), "the serial's line only");
	r = run({ FAIL_settings: "1", FAIL_setprop: "1" });
	assert.equal(r.status, 1);
	assert.equal(r.stderr, "not renewed: android_id netd\n");
	assert.ok(!`${r.stdout}${r.stderr}`.includes(ID) && !`${r.stdout}${r.stderr}`.includes(SECRET), "no value printed");
});

test("renewIds: two phones get two different ids (the step holds no state)", async () => {
	const one = fakeVm(() => ({})), two = fakeVm(() => ({}));
	assert.equal(await renewIds(one.vm), "");
	assert.equal(await renewIds(two.vm), "");
	assert.equal(one.calls.length, 1, "one exec");
	assert.equal(two.calls.length, 1, "one exec");
	assert.notEqual(one.calls[0]!.cmd, two.calls[0]!.cmd);
	const values = (cmd: string) => /android_id ([0-9a-f]{16}) .*stable_secret ([0-9a-f:]{39}) /.exec(cmd)!.slice(1);
	const [id1, s1] = values(one.calls[0]!.cmd), [id2, s2] = values(two.calls[0]!.cmd);
	assert.ok(id1 !== id2 && s1 !== s2, "a new android_id and a new secret each");
	assert.match(s1!, SECRET_RE);
	// The same randomness gives the same command: nothing is carried from one phone to the next.
	const bytes = Array.from({ length: 24 }, (_, i) => 0x30 + i);
	const a = fakeVm(() => ({})), b = fakeVm(() => ({}));
	await renewIds(a.vm, fixed(bytes));
	await renewIds(b.vm, fixed(bytes));
	assert.equal(a.calls[0]!.cmd, b.calls[0]!.cmd);
});

test("statsOff: a fresh boot runs STATS_OFF_SH once; a restore does not", async () => {
	// The command as measured on 15 and 17.
	assert.equal(STATS_OFF_SH, "while read -r e k v; do [ \"$e\" = export ] && export \"$k=$v\"; done < /data/system/environ/classpath; export ANDROID_DATA=/data ANDROID_ROOT=/system ANDROID_ART_ROOT=/apex/com.android.art ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata ANDROID_STORAGE=/storage\n" +
		"content insert --uri content://lineagesettings/secure --bind name:s:stats_collection --bind value:s:0");
	const ok = fakeVm(() => ({}));
	assert.equal(await statsOff(ok.vm), "");
	assert.deepEqual(ok.calls.map((c) => c.cmd), [STATS_OFF_SH]);
	assert.equal(await statsOff(fakeVm(() => ({ exitCode: 1, stderr: "Error while accessing provider:lineagesettings\n" })).vm),
		"LineageOS's stats were not turned off (Error while accessing provider:lineagesettings)");
	assert.equal(await statsOff(fakeVm(() => new Error("kwtty: the connection failed")).vm), "LineageOS's stats were not turned off: kwtty: the connection failed");
	// android.ts: one call, at a fresh boot's completion only.
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const body = (from: string) => {
		const at = src.indexOf(from);
		assert.ok(at >= 0, from);
		return src.slice(at, src.indexOf("\n}\n", at));
	};
	assert.equal(src.split("statsOff(").length - 1, 1, "one call");
	assert.match(body("async function statsOffNow("), /const why = await statsOff\(vm\);/);
	assert.equal(src.split("statsOffNow(").length - 1, 2, "the function and its one use");
	assert.match(body("function running("), /\n\tif \(booted\) onBoot\.push\(\(\) => void statsOffNow\(vm\)\);\n/);
	assert.ok(!body("async function wakeRestored(").includes("statsOff"), "a restore does not");
});

test("renew: facts record ok and ms only, never an id", async () => {
	// The guest's answer may hold the command (a shell's error, or a program that prints its arguments): the reason does not.
	const echo = fakeVm((cmd) => ({ exitCode: 1, stdout: cmd, stderr: `Failed to set property: ${cmd}\n` }));
	const why = await renewIds(echo.vm);
	const [id, secret] = /android_id ([0-9a-f]{16}) .*stable_secret ([0-9a-f:]{39}) /.exec(echo.calls[0]!.cmd)!.slice(1) as [string, string];
	assert.equal(why, "the IDs were not renewed (exit 1)");
	const thrown = fakeVm((cmd) => new Error(`exec failed: ${cmd}`));
	const why2 = await renewIds(thrown.vm);
	const [id2, secret2] = /android_id ([0-9a-f]{16}) .*stable_secret ([0-9a-f:]{39}) /.exec(thrown.calls[0]!.cmd)!.slice(1) as [string, string];
	for (const [w, i, s] of [[why, id, secret], [why2, id2, secret2]] as const) {
		assert.ok(!w.includes(i) && !w.includes(s), "no value in the reason");
		assert.ok(!w.includes(s.replace(/(^|:)0+(?=[0-9a-f])/g, "$1")), "nor the secret's short form");
	}
	// android.ts keeps whether the phone has its own IDs, the restore's ms and tries, and each save's run: no value.
	const code = page.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
	assert.match(page, /\ninterface RenewFacts \{ ok: boolean; ms: number; tries: number; atSave\?: Array<\{ ok: boolean; ms: number \}> \}\n/);
	assert.equal(code.match(/facts\.renew\b/g)?.length, 2, "set by the restore, updated by a save's run");
	assert.ok(code.includes("facts.renew = { ok: !why, ms, tries } satisfies RenewFacts;"));
	assert.ok(code.includes("const f = facts.renew as RenewFacts;"));
	const wake = bodyOf("async function wakeRestored(");
	assert.match(wake, /renewed: \(why, ms, tries\) => \{/);
	assert.ok(wake.includes("IDs renewed"));
	assert.ok(!/renewIds|newAndroidId|newStableSecret|renewIdsSh/.test(page), "android.ts never holds a value");
});
