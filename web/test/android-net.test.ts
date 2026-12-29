// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the Debug panel's network speed (src/android-net.ts) without a DOM or a kernel, against a fake machine
// that records the shapes it is given and the commands it runs: the presets, Fast, Offline and the way back, a snapshot's
// hooks, the mockup's words, and the page's start at Fast. Also, from the sources as text: how android.ts wires it.
//
//   node --test web/test/android-net.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { NetShape } from "../../js/core/net-shape.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import { NETWORK_RENEW } from "../src/android-manifest.ts";
import { NET_NOTES, NET_PRESETS, OFFLINE_SH, ONLINE_SH, netControl } from "../src/android-net.ts";
import { PHONE_DEBUG_NONE, androidUi, phoneDebugOf, type DebugUi, type NetPreset } from "../src/android-ui.ts";
import { DEVICE_KEPT } from "../src/wasmdroid-text.ts";

const DEBUG_START: DebugUi = { tab: "crashes", phone: 0, phones: { 0: PHONE_DEBUG_NONE } };

/** A machine that records `netShape` calls and the sh -c commands, answering with `exitCode`. */
function fakeVm() {
	const events: string[] = [];
	const shapes: Array<NetShape | null> = [];
	const h = {
		events, shapes, exitCode: 0,
		vm: {
			netShape: (s: NetShape | null) => {
				shapes.push(s);
				events.push(`shape ${s ? s.bps : "none"}`);
			},
			exec: async (_f: string, args: string[]) => {
				events.push(args[1]!);
				return { exitCode: h.exitCode, stdout: "", stderr: h.exitCode ? "boom" : "" };
			},
		},
	};
	return h;
}
const session = (h: ReturnType<typeof fakeVm> | null, phone = 0) => netControl({ phone: () => phone, vm: () => (h ? (h.vm as unknown as WorkerKernel) : null) });
const pick = () => phoneDebugOf(androidUi.get()).device.net;

test.beforeEach(() => androidUi.set({ debug: DEBUG_START }));

test("net: 4G, 3G and Slow shape the worker; Fast clears it; Offline takes eth0 down, and another pick brings it back with NETWORK_RENEW", async () => {
	assert.deepEqual(NET_PRESETS, { "4g": { bps: 10_000_000, rttMs: 50 }, "3g": { bps: 1_500_000, rttMs: 150 }, slow: { bps: 400_000, rttMs: 400 } });
	assert.equal(OFFLINE_SH, "ip link set eth0 down");
	const h = fakeVm(), net = session(h);
	for (const p of ["4g", "3g", "slow"] as const) {
		assert.equal(await net.set(p), "");
		assert.deepEqual(h.shapes.at(-1), NET_PRESETS[p]);
		assert.equal(pick(), p);
	}
	await net.set("fast");
	assert.equal(h.shapes.at(-1), null);
	assert.equal(pick(), "fast");
	assert.ok(!h.events.some((e) => e === OFFLINE_SH || e === NETWORK_RENEW), "no command while online");
	h.events.length = 0;
	await net.set("offline");
	assert.deepEqual(h.events, ["shape none", OFFLINE_SH]);
	assert.equal(pick(), "offline");
	h.events.length = 0;
	await net.set("3g");
	assert.deepEqual(h.events, [`shape ${NET_PRESETS["3g"].bps}`, NETWORK_RENEW]);
	h.events.length = 0;
	await net.set("offline");
	await net.set("fast");
	assert.deepEqual(h.events, ["shape none", OFFLINE_SH, "shape none", NETWORK_RENEW]);
});

test("net: a failed command is said in the store's note, and a later pick clears it", async () => {
	const h = fakeVm(), net = session(h);
	h.exitCode = 1;
	const why = await net.set("offline");
	assert.equal(why, "boom");
	assert.match(phoneDebugOf(androidUi.get()).device.note ?? "", /boom/);
	h.exitCode = 0;
	assert.equal(await net.set("fast"), "");
	assert.equal(phoneDebugOf(androidUi.get()).device.note, null);
	assert.equal(await session(null).set("4g"), "no phone runs");
});

test("net: a failed command puts the pick and its shape back, and a failed Offline after a snapshot is said", async () => {
	const h = fakeVm(), net = session(h);
	await net.set("3g");
	h.exitCode = 1;
	assert.equal(await net.set("offline"), "boom");
	assert.equal(pick(), "3g", "the radio shows what the phone has");
	assert.deepEqual(h.shapes.at(-1), NET_PRESETS["3g"]);
	assert.match(phoneDebugOf(androidUi.get()).device.note ?? "", /boom/);
	h.events.length = 0;
	await net.beforeSnapshot();
	assert.deepEqual(h.events, [], "no Offline to lift");
	h.exitCode = 0;
	await net.set("offline");
	h.exitCode = 1;
	assert.equal(await net.set("4g"), "boom");
	assert.equal(pick(), "offline");
	assert.deepEqual(h.shapes.at(-1), null);
	// A snapshot under Offline whose OFFLINE_SH fails after it: the note says so.
	h.exitCode = 0;
	await net.set("offline");
	await net.beforeSnapshot();
	h.exitCode = 1;
	androidUi.set({ debug: DEBUG_START });
	net.afterSnapshot();
	await new Promise((r) => setImmediate(r));
	assert.match(phoneDebugOf(androidUi.get()).device.note ?? "", /boom/);
});

test("net: a snapshot's hook waits for a pick still running", async () => {
	const h = fakeVm(), net = session(h);
	void net.set("offline");
	await net.beforeSnapshot();
	assert.deepEqual(h.events, ["shape none", OFFLINE_SH, ONLINE_SH]);
	net.afterSnapshot();
	await new Promise((r) => setImmediate(r));
	assert.deepEqual(h.events.at(-1), OFFLINE_SH);
});

test("net: picks made together run one after the other", async () => {
	const h = fakeVm(), net = session(h);
	await Promise.all([net.set("offline"), net.set("4g")]);
	assert.deepEqual(h.events, ["shape none", OFFLINE_SH, `shape ${NET_PRESETS["4g"].bps}`, NETWORK_RENEW]);
});

test("net: a snapshot brings eth0 up first and down again after while Offline stays picked", async () => {
	const h = fakeVm(), net = session(h);
	await net.beforeSnapshot();
	net.afterSnapshot();
	assert.deepEqual(h.events, [], "online: nothing to do");
	await net.set("offline");
	h.events.length = 0;
	await net.beforeSnapshot();
	assert.deepEqual(h.events, [ONLINE_SH]);
	assert.equal(pick(), "offline");
	net.afterSnapshot();
	await new Promise((r) => setImmediate(r));
	assert.deepEqual(h.events, [ONLINE_SH, OFFLINE_SH]);
	assert.equal(pick(), "offline");
	net.afterSnapshot();
	await new Promise((r) => setImmediate(r));
	assert.equal(h.events.length, 2, "once per snapshot");
});

test("net: a new machine puts the network back to Fast with its shape cleared", async () => {
	const h = fakeVm(), net = session(h);
	await net.set("offline");
	h.events.length = 0;
	net.ready();
	assert.equal(pick(), "fast");
	assert.deepEqual(h.events, ["shape none"], "no command: the new machine's network is up");
	await net.beforeSnapshot();
	net.afterSnapshot();
	assert.deepEqual(h.events, ["shape none"], "nothing of Offline is left to lift");
});

test("net: the notes and the kept line are the mockup's", () => {
	assert.deepEqual(NET_NOTES, {
		fast: "As fast as the relay",
		"4g": "About 10 Mbit/s, 50 ms delay",
		"3g": "About 1.5 Mbit/s, 150 ms delay",
		slow: "About 400 kbit/s, 400 ms delay",
		offline: "No internet; apps see no network",
	});
	assert.equal(DEVICE_KEPT, "Screen, language, time zone and location are kept in your saved phone; network speed is this page's and is not saved.");
});

test("net: a new page starts at Fast (the speed is not saved)", async () => {
	const p: NetPreset = pick();
	assert.equal(p, "fast");
	assert.equal(PHONE_DEBUG_NONE.device.net, "fast");
	const h = fakeVm();
	await session(h).set("slow");
	// Another page: a new store and a new session know nothing of it, and what is saved never holds it.
	androidUi.set({ debug: DEBUG_START });
	assert.equal(pick(), "fast");
	const h2 = fakeVm(), again = session(h2);
	await again.beforeSnapshot();
	assert.deepEqual(h2.events, []);
	const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
	assert.ok(!/localStorage|sessionStorage|indexedDB/.test(src("../src/android-net.ts")), "nothing is stored");
});

test("android.ts wires the session beside the Debug panel's: the hooks of every snapshot, the machine, the Device part", () => {
	const src = src_("../src/android.ts");
	assert.match(src, /const netSession = netControl\(\{ phone: \(\) => androidUi\.get\(\)\.debug\.phone, vm: \(\) => netVm \}\);\n\s*setNetApi\(\{\n\t\.\.\.netSession,\n\tset: \(p\) => \{\n\t\tagent\.personInput\("device"\);\n\t\treturn netSession\.set\(p\);\n\t\},\n\}\);/);
	assert.equal(src.split("netSession.beforeSnapshot()").length - 1, 2, "Off's hook and Save's");
	assert.equal(src.split("netSession.afterSnapshot()").length - 1, 3, "a save that goes on, a refused Save my phone and a refused Save snapshot");
	assert.equal(src.split("deviceSession.settled()").length - 1, 2, "both hooks wait for the device's picks");
	assert.ok(!/\bnetPick\b/.test(src_("../src/android-net.ts")), "no unused helper");
	assert.match(src, /netVm = vm;/);
	assert.match(src_("../src/components/android/DebugPanel.tsx"), /<div className="dbg-pane" data-pane="device"><DevicePane \/><\/div>/);
});
function src_(path: string) {
	return readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}
