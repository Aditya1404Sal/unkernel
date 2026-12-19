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
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { NETWORK_RENEW, SCANOUT_WAKE } from "../src/android-manifest.ts";
import { IDS_MS, STATS_OFF_SH, newAndroidId, newStableSecret, renewFor, renewIds, renewIdsSh, restoreWake, statsOff } from "../src/android-renew.ts";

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
		"echo <secret>",
		"/proc/sys/net/ipv6/conf/eth0/stable_secret",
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
		renewed: (why, ms) => order.push(`renewed "${why}" ${typeof ms}`),
		woke: (why) => order.push(`woke "${why}"`),
	});
	assert.deepEqual(r, { wake: "", network: "", ids: "" });
	assert.deepEqual(order, ["ids", 'renewed "" number', SCANOUT_WAKE, 'woke ""', NETWORK_RENEW], "the IDs, then the wake, then the link bounce");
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
	const failed = fakeVm((cmd) => (isIds(cmd) ? { exitCode: 1, stderr: "not renewed: netd eth0\n" } : {}));
	const whys: string[] = [];
	const r = await restoreWake(failed.vm, { renew: true, network: true, renewed: (why) => whys.push(why) });
	assert.deepEqual(r, { wake: "", network: "", ids: "the IDs were not renewed (netd, eth0)" });
	assert.deepEqual(whys, ["the IDs were not renewed (netd, eth0)"]);
	assert.deepEqual(failed.calls.map((c) => (isIds(c.cmd) ? "ids" : c.cmd)), ["ids", SCANOUT_WAKE, NETWORK_RENEW]);
	const late = fakeVm((cmd) => (isIds(cmd) ? undefined : {}));
	const t0 = performance.now();
	const l = await restoreWake(late.vm, { renew: true, network: true }, { idsMs: 50 });
	assert.deepEqual(l, { wake: "", network: "", ids: "the IDs were not renewed: no answer within 0.05 s" });
	assert.ok(performance.now() - t0 < 3000, "the limit, not more");
	assert.equal(late.calls[0]!.signal?.aborted, true, "the ID step's shell is killed at its limit");
	assert.deepEqual(late.calls.map((c) => (isIds(c.cmd) ? "ids" : c.cmd)), ["ids", SCANOUT_WAKE, NETWORK_RENEW]);
	const broken = fakeVm((cmd) => (isIds(cmd) ? new Error("kwtty: the connection failed") : {}));
	assert.deepEqual(await restoreWake(broken.vm, { renew: true, network: true }),
		{ wake: "", network: "", ids: "the IDs were not renewed: kwtty: the connection failed" });
	assert.deepEqual(broken.calls.map((c) => (isIds(c.cmd) ? "ids" : c.cmd)), ["ids", SCANOUT_WAKE, NETWORK_RENEW]);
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
	// android.ts keeps whether it ran and how long it took; the status line says renewed or why not.
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
	assert.equal(code.match(/facts\.renew\b/g)?.length, 1, "set in one place");
	assert.ok(src.includes("facts.renew = { ok: !why, ms };"));
	const at = src.indexOf("async function wakeRestored(");
	const wake = src.slice(at, src.indexOf("\n}\n", at));
	assert.match(wake, /renewed: \(why, ms\) => \{/);
	assert.ok(wake.includes('"IDs renewed"'));
	assert.ok(!/renewIds|newAndroidId|newStableSecret|renewIdsSh/.test(src), "android.ts never holds a value");
});
