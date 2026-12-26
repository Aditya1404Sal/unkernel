// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the running phones ask of the computer (src/phones-budget.ts): counted from the held CPU locks, and the warning
// (from two phones on; the memory sentence only under Chrome's cap of 8 GB), shown and cleared from the locks held now.
//
//   node --test web/test/phones-budget.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { cpuLock, memLock } from "../src/phone-locks.ts";
import { LITE_PHONE_GB, PHONE_GB, checkPhones, phonesBudget, phonesWarning } from "../src/phones-budget.ts";
import { cpusWarning, memoryWarning } from "../src/wasmdroid-text.ts";
import { fakeLocks, hold, settle } from "./fake-locks.ts";

test("phonesBudget: counts phones and CPUs from the held CPU locks; other names ignored", () => {
	assert.deepEqual(phonesBudget([]), { phones: 0, cpus: 0, gb: 0 });
	assert.deepEqual(phonesBudget(["wasmdroid.cpus:0:4", "wasmdroid.cpus:1:8", "wasmdroid.phone:0", "wasmdroid.store:17", "wasmdroid.cpus:x:4"]), { phones: 2, cpus: 12, gb: 2 * PHONE_GB });
});

test("budget: two full and one lite count 6 GB plus LITE_PHONE_GB; a v11 tab's lock counts as full", () => {
	const held = [cpuLock(0, 4), memLock(0, 2048), cpuLock(1, 8), memLock(1, 2048), cpuLock(2, 4), memLock(2, 1536), "wasmdroid.phone:2"];
	assert.deepEqual(phonesBudget(held), { phones: 3, cpus: 16, gb: 6 + LITE_PHONE_GB });
	// A v11 tab holds its CPU lock alone: a full phone.
	assert.deepEqual(phonesBudget([cpuLock(0, 4), cpuLock(3, 4), memLock(3, 1536)]), { phones: 2, cpus: 8, gb: PHONE_GB + LITE_PHONE_GB });
	// A memory lock without its phone's CPU lock is no phone.
	assert.deepEqual(phonesBudget([memLock(5, 1536)]), { phones: 0, cpus: 0, gb: 0 });
});

test("budget: a 3 or 4 GB phone uses about 4 or 5 GB, also beside Lite and v11 phones", () => {
	const large = [cpuLock(0, 4), memLock(0, 4096)];
	assert.deepEqual(phonesBudget(large), { phones: 1, cpus: 4, gb: 5 });
	const both = phonesBudget([...large, memLock(1, 3072), cpuLock(1, 4)]);
	assert.deepEqual(both, { phones: 2, cpus: 8, gb: 9 });
	assert.equal(phonesWarning({ ...both, cores: 8, memGb: 6 }), memoryWarning(2, 9, 6));
	assert.equal(phonesBudget([...large, cpuLock(2, 4), memLock(2, 1536), cpuLock(3, 4)]).gb, 5 + LITE_PHONE_GB + PHONE_GB);
});

test("budget: LITE_PHONE_GB is lite's measured tab memory, rounded up to 0.5", () => {
	// A lite 17 at idle: 2.44 GiB in the tab (its renderer and GPU process).
	assert.equal(LITE_PHONE_GB, 2.5);
	assert.deepEqual(phonesBudget([cpuLock(0, 4), memLock(0, 1536), cpuLock(1, 4), memLock(1, 1536)]), { phones: 2, cpus: 8, gb: 5 });
});

test("phonesWarning: two phones of 4 CPUs on 18 cores: none; 8 + 8 + 4 CPUs on 18 cores: the CPU sentence; four phones on 4 GB: the memory sentence; both joined; no deviceMemory: the CPU rule only", () => {
	assert.equal(PHONE_GB, 3);
	assert.equal(phonesWarning({ phones: 2, cpus: 8, gb: 6, cores: 18, memGb: 8 }), null);
	assert.equal(phonesWarning({ phones: 3, cpus: 20, gb: 9, cores: 18, memGb: 16 }), cpusWarning(3, 20, 18));
	assert.equal(phonesWarning({ phones: 4, cpus: 16, gb: 12, cores: 18, memGb: 4 }), memoryWarning(4, 12, 4));
	assert.equal(phonesWarning({ phones: 4, cpus: 20, gb: 12, cores: 18, memGb: 4 }), `${cpusWarning(4, 20, 18)} ${memoryWarning(4, 12, 4)}`);
	assert.equal(phonesWarning({ phones: 4, cpus: 20, gb: 12, cores: 18, memGb: undefined }), cpusWarning(4, 20, 18));
	assert.equal(phonesWarning({ phones: 0, cpus: 0, gb: 0, cores: 1, memGb: 1 }), null);
});

test("phonesWarning: from two phones on; CPUs equal to the cores, or memory equal to the need: none; at Chrome's cap of 8 GB no memory sentence", () => {
	assert.equal(phonesWarning({ phones: 1, cpus: 32, gb: 3, cores: 4, memGb: 2 }), null, "one phone: its own lines say it");
	assert.equal(phonesWarning({ phones: 2, cpus: 18, gb: 6, cores: 18, memGb: undefined }), null, "CPUs = cores");
	assert.equal(phonesWarning({ phones: 2, cpus: 19, gb: 6, cores: 18, memGb: undefined }), cpusWarning(2, 19, 18));
	assert.equal(phonesWarning({ phones: 2, cpus: 8, gb: 6, cores: 18, memGb: 6 }), null, "need = memory");
	assert.equal(phonesWarning({ phones: 3, cpus: 8, gb: 9, cores: 18, memGb: 6 }), memoryWarning(3, 9, 6));
	assert.equal(phonesWarning({ phones: 4, cpus: 8, gb: 12, cores: 18, memGb: 8 }), null, "8 GB may be more: Chrome reports no more than 8");
	assert.equal(phonesWarning({ phones: 4, cpus: 20, gb: 12, cores: 18, memGb: 8 }), cpusWarning(4, 20, 18));
});

test("checkPhones: the warning from the CPU locks held now, shown, then cleared once a phone ends", async () => {
	const locks = fakeLocks(), shown: Array<string | null> = [];
	const a = await hold(locks, cpuLock(0, 8)), b = await hold(locks, cpuLock(1, 8));
	await checkPhones({ locks, cores: 12, memGb: 4, show: (w) => void shown.push(w) });
	b();
	await settle();
	await checkPhones({ locks, cores: 12, memGb: 4, show: (w) => void shown.push(w) });
	assert.deepEqual(shown, [`${cpusWarning(2, 16, 12)} ${memoryWarning(2, 6, 4)}`, null]);
	a();
});

test("warning: the memory sentence uses the added GB of the held phones, not phones x PHONE_GB", () => {
	assert.equal(phonesWarning({ phones: 3, cpus: 8, gb: 7, cores: 18, memGb: 6 }), memoryWarning(3, 7, 6));
	assert.equal(phonesWarning({ phones: 3, cpus: 8, gb: 6, cores: 18, memGb: 6 }), null, "gb = memory");
	const gb = phonesBudget([cpuLock(0, 4), memLock(0, 2048), cpuLock(1, 4), memLock(1, 1536)]).gb;
	assert.equal(gb, PHONE_GB + LITE_PHONE_GB);
});
