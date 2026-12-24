// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Each tab's phone number and the locks split from the one-tab lock (src/phone-locks.ts), over fake-locks' LockManager:
// one manager is one browser profile, and every tab of a test asks it.
//
//   node --test web/test/phone-locks.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { ADB_PHONES } from "../src/adb-wire.ts";
import { lockOf } from "../src/android-versions.ts";
import { LAN_CHANNEL, PHONES_CHANNEL, PHONES_MAX, PHONE_N_KEY, cpuLock, heldNames, holdMachine, memLock, holdStore, lanAddress, phoneNumberLock, phonesMessage, savedLock, storeLock, takePhoneNumber, whileFree } from "../src/phone-locks.ts";
import { fakeLocks, heldNow, hold, settle } from "./fake-locks.ts";
import { LAN_PEERS } from "../../js/core/net-lan.ts";

test("fakeLocks: shared requests together, an exclusive one alone, in the order asked; ifAvailable never waits", async () => {
	const locks = fakeLocks(), seen: string[] = [], ends = new Map<string, () => void>();
	const ask = (who: string, mode: LockMode) => locks.request("x", { mode }, () => (seen.push(who), new Promise<void>((r) => ends.set(who, r))));
	const all = [ask("s1", "shared"), ask("s2", "shared"), ask("e", "exclusive"), ask("s3", "shared")];
	await settle();
	assert.deepEqual(seen, ["s1", "s2"]);
	assert.equal(await locks.request("x", { ifAvailable: true, mode: "shared" }, (l) => l), null, "a shared request waits behind a waiting exclusive one");
	ends.get("s1")!();
	await settle();
	assert.deepEqual(seen, ["s1", "s2"], "the exclusive one waits for every shared one");
	ends.get("s2")!();
	await settle();
	assert.deepEqual(seen, ["s1", "s2", "e"], "s3 waits for e, asked before it");
	ends.get("e")!();
	await settle();
	assert.deepEqual(seen, ["s1", "s2", "e", "s3"]);
	ends.get("s3")!();
	await Promise.all(all);
	assert.deepEqual((await locks.query()).held, []);
});

test("takePhoneNumber: the first tab gets 0, a second 1; a released number is the lowest free again", async () => {
	const locks = fakeLocks();
	const a = await takePhoneNumber({ locks, last: null });
	const b = await takePhoneNumber({ locks, last: null });
	assert.equal(a?.n, 0);
	assert.equal(b?.n, 1);
	a!.release();
	await settle();
	const c = await takePhoneNumber({ locks, last: null });
	assert.equal(c?.n, 0);
	assert.deepEqual(await heldNow(locks), ["wasmdroid.phone:0 exclusive", "wasmdroid.phone:1 exclusive"]);
});

test("takePhoneNumber: two tabs asking at once get 0 and 1", async () => {
	const locks = fakeLocks();
	const [a, b] = await Promise.all([takePhoneNumber({ locks, last: null }), takePhoneNumber({ locks, last: null })]);
	assert.deepEqual([a?.n, b?.n], [0, 1]);
	// Two reloads that both had 1: one keeps it, the other takes the lowest free.
	const two = fakeLocks();
	const [c, d] = await Promise.all([takePhoneNumber({ locks: two, last: 1, pauseMs: 1 }), takePhoneNumber({ locks: two, last: 1, pauseMs: 1 })]);
	assert.deepEqual([c?.n, d?.n], [1, 0]);
});

test("takePhoneNumber: a reload asks its last number first and waits up to 5 × 250 ms for it, then takes the lowest free", async () => {
	// The old document still holds 2 until its second refusal; 0 is another tab's.
	const locks = fakeLocks();
	await hold(locks, phoneNumberLock(0));
	const old = await hold(locks, phoneNumberLock(2));
	let refused = 0;
	const reload = {
		query: () => locks.query(),
		request: (name: string, o: LockOptions, f: LockGrantedCallback<unknown>) => locks.request(name, o, (l) => {
			if (!l && ++refused === 2) old();
			return f(l);
		}),
	} as LockManager;
	const t0 = performance.now();
	const kept = await takePhoneNumber({ locks: reload, last: 2 });
	assert.equal(kept?.n, 2, "its last number, not the lowest free (1)");
	assert.ok(performance.now() - t0 >= 2 * 250 - 5, "two pauses of 250 ms");
	assert.deepEqual(locks.asked.filter((a) => a.endsWith("ifAvailable")), Array(3).fill("wasmdroid.phone:2 exclusive ifAvailable"));
	// The last number stays taken: five asks, 250 ms apart, then the lowest free.
	const busy = fakeLocks();
	await hold(busy, phoneNumberLock(0));
	await hold(busy, phoneNumberLock(2));
	const t1 = performance.now();
	const other = await takePhoneNumber({ locks: busy, last: 2 });
	assert.ok(performance.now() - t1 >= 4 * 250 - 5, "four pauses of 250 ms");
	assert.equal(other?.n, 1);
	assert.deepEqual(busy.asked.filter((a) => a.endsWith("ifAvailable")), [
		...Array(5).fill("wasmdroid.phone:2 exclusive ifAvailable"),
		"wasmdroid.phone:0 exclusive ifAvailable", "wasmdroid.phone:1 exclusive ifAvailable",
	]);
	// A number out of range is not asked for.
	const fresh = fakeLocks();
	assert.equal((await takePhoneNumber({ locks: fresh, last: PHONES_MAX }))?.n, 0);
	assert.deepEqual(fresh.asked, ["wasmdroid.phone:0 exclusive ifAvailable"]);
});

test("takePhoneNumber: with all 8 held it gives null", async () => {
	assert.equal(PHONES_MAX, 8);
	assert.equal(PHONES_MAX, ADB_PHONES, "one rule with the relay's phones");
	const locks = fakeLocks();
	for (let n = 0; n < 8; n++) await hold(locks, phoneNumberLock(n));
	assert.equal(await takePhoneNumber({ locks, last: null }), null);
	assert.equal(await takePhoneNumber({ locks, last: 5, pauseMs: 1 }), null);
	assert.equal((await heldNow(locks)).length, 8);
});

test("whileFree: runs only while every name is free, gives \"held\" otherwise, and holds nothing after", async () => {
	const locks = fakeLocks(), names = [storeLock("16"), lockOf("16")];
	let inside: string[] = [];
	assert.equal(await whileFree(locks, names, async () => ((inside = await heldNow(locks)), 7)), 7);
	assert.deepEqual(inside, ["kwdisk:android16 exclusive", "wasmdroid.store:16 exclusive"]);
	assert.deepEqual(await heldNow(locks), []);
	// Either name held by another tab: not run.
	const never = async () => assert.fail("ran while held");
	const store = await hold(locks, storeLock("16"), "shared");
	assert.equal(await whileFree(locks, names, never), "held");
	assert.deepEqual(await heldNow(locks), ["wasmdroid.store:16 shared"]);
	store();
	const v10 = await hold(locks, lockOf("16"));
	assert.equal(await whileFree(locks, names, never), "held");
	assert.deepEqual(await heldNow(locks), ["kwdisk:android16 exclusive"], "the store lock it took went again");
	v10();
	// A failing callback: its error, and nothing held.
	await assert.rejects(whileFree(locks, names, async () => { throw new Error("prune"); }), /prune/);
	assert.deepEqual(await heldNow(locks), []);
	// No Web Locks: at once.
	assert.equal(await whileFree(undefined, names, async () => 1), 1);
});

test("holdStore: alone it prunes, then holds the store shared", async () => {
	const locks = fakeLocks();
	let during: string[] = [];
	const h = await holdStore({ locks, v: "16", prune: async () => void (during = await heldNow(locks)) });
	assert.equal(h.pruned, true);
	assert.deepEqual(during, ["kwdisk:android16 exclusive", "wasmdroid.store:16 exclusive"], "the prune runs with no other tab on 16");
	assert.deepEqual(await heldNow(locks), ["wasmdroid.store:16 shared"]);
	h.release();
	await settle();
	assert.deepEqual(await heldNow(locks), []);
});

test("holdStore: beside a tab that holds the store, or a /v10/ tab that holds lockOf, it skips the prune and still holds", async () => {
	const never = async () => assert.fail("pruned while another tab reads the files");
	const locks = fakeLocks();
	await hold(locks, storeLock("17"), "shared");
	const a = await holdStore({ locks, v: "17", prune: never });
	assert.equal(a.pruned, false);
	assert.deepEqual(await heldNow(locks), ["wasmdroid.store:17 shared", "wasmdroid.store:17 shared"]);
	const v10 = fakeLocks();
	await hold(v10, lockOf("17"));
	const b = await holdStore({ locks: v10, v: "17", prune: never });
	assert.equal(b.pruned, false);
	assert.deepEqual(await heldNow(v10), ["kwdisk:android exclusive", "wasmdroid.store:17 shared"]);
});

test("holdStore: a tab that starts while another prunes gets its shared hold only after that prune", async () => {
	const locks = fakeLocks(), seen: string[] = [];
	let endPrune = () => {}, started = () => {};
	const pruning = new Promise<void>((r) => (endPrune = r)), inPrune = new Promise<void>((r) => (started = r));
	const a = holdStore({ locks, v: "15", prune: async () => { started(); await pruning; seen.push("pruned"); } });
	await inPrune;
	const b = holdStore({ locks, v: "15", prune: async () => assert.fail("a second prune") }).then((h) => (seen.push("b holds"), h));
	await settle();
	assert.deepEqual(seen, [], "no shared hold while the prune runs");
	endPrune();
	const [ha, hb] = await Promise.all([a, b]);
	assert.deepEqual(seen, ["pruned", "b holds"]);
	assert.deepEqual([ha.pruned, hb.pruned], [true, false]);
	assert.deepEqual(await heldNow(locks), ["wasmdroid.store:15 shared", "wasmdroid.store:15 shared"]);
	// A prune that fails: the error, and no hold left behind.
	const c = fakeLocks();
	await assert.rejects(holdStore({ locks: c, v: "15", prune: async () => { throw new Error("opfs"); } }), /opfs/);
	await settle();
	assert.deepEqual(await heldNow(c), []);
});

test("heldNames: the held names query() lists", async () => {
	const locks = fakeLocks();
	await hold(locks, phoneNumberLock(3));
	await hold(locks, storeLock("17"), "shared");
	await hold(locks, cpuLock(3, 4));
	void hold(locks, storeLock("17"));
	await settle();
	assert.deepEqual((await heldNames(locks)).sort(), ["wasmdroid.cpus:3:4", "wasmdroid.phone:3", "wasmdroid.store:17"], "a waiting request is not held");
});

test("holdMachine: a running phone's CPU lock and its memory lock, held together and let go together", async () => {
	const locks = fakeLocks();
	const h = await holdMachine(locks, 2, 4, 1536);
	assert.deepEqual((await heldNames(locks)).sort(), ["wasmdroid.cpus:2:4", "wasmdroid.mem:2:1536"]);
	h.release();
	await settle();
	assert.deepEqual(await heldNames(locks), []);
});

test("lanAddress: 0 is 10.0.2.15, 7 is 10.0.2.22", () => {
	assert.equal(lanAddress(0), "10.0.2.15");
	assert.equal(lanAddress(1), "10.0.2.16");
	assert.equal(lanAddress(7), "10.0.2.22");
});

test("lock and channel names: the phone, store, saved-phone and CPU locks; the tab's number key; the LAN and phones channels", () => {
	assert.equal(phoneNumberLock(2), "wasmdroid.phone:2");
	assert.equal(storeLock("16"), "wasmdroid.store:16", "the name /v10/ also checks");
	assert.equal(savedLock("17", "3f9c0a7d5e21b864"), "wasmdroid.saved:17:3f9c0a7d5e21b864");
	assert.equal(cpuLock(1, 8), "wasmdroid.cpus:1:8");
	assert.equal(memLock(1, 1536), "wasmdroid.mem:1:1536");
	assert.match(memLock(3, 2048), /^wasmdroid\.mem:3:2048$/);
	assert.doesNotMatch(memLock(1, 1536), /^wasmdroid\.cpus:\d+:(\d+)$/, "/v11/'s count of cpus locks never takes it for a phone");
	assert.equal(PHONE_N_KEY, "wasmdroid.phone-n");
	assert.deepEqual([LAN_CHANNEL, PHONES_CHANNEL], ["wasmdroid.lan", "wasmdroid.phones"]);
});

test("phonesMessage: a save, a rename asked, answered at once and done, a delete, and where a phone runs (its version and id only)", () => {
	const id = "00000000000000a0";
	for (const m of [
		{ kind: "saved", v: "17", id, name: "a" }, { kind: "rename", v: "16", id, name: "b" }, { kind: "renaming", v: "17", id, name: "b" },
		{ kind: "renamed", v: "17", id, name: "b" }, { kind: "deleted", v: "15", id }, { kind: "runs", v: "17", id },
	]) assert.deepEqual(phonesMessage(m), m, m.kind);
	for (const bad of [null, "runs", { kind: "runs", v: "14", id }, { kind: "runs", v: "17" }, { kind: "rename", v: "17", id }, { kind: "renaming", v: "17", id }, { kind: "other", v: "17", id }, { kind: "saved", v: "17", id, name: 3 }])
		assert.equal(phonesMessage(bad), null, JSON.stringify(bad));
	// "runs" carries no name.
	assert.deepEqual(phonesMessage({ kind: "runs", v: "17", id, name: "x" }), null);
});

test("PHONES_MAX equals the LAN's LAN_PEERS: every phone number has a LAN address", () => {
	assert.equal(PHONES_MAX, LAN_PEERS);
	assert.equal(lanAddress(PHONES_MAX - 1), "10.0.2.22");
});
