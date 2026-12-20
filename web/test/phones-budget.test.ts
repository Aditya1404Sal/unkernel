// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the running phones ask of the computer (src/phones-budget.ts): counted from the held CPU locks, and the warning.
//
//   node --test web/test/phones-budget.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { PHONE_GB, phonesBudget, phonesWarning } from "../src/phones-budget.ts";
import { cpusWarning, memoryWarning } from "../src/wasmdroid-text.ts";

test("phonesBudget: counts phones and CPUs from the held CPU locks; other names ignored", () => {
	assert.deepEqual(phonesBudget([]), { phones: 0, cpus: 0 });
	assert.deepEqual(phonesBudget(["wasmdroid.cpus:0:4", "wasmdroid.cpus:1:8", "wasmdroid.phone:0", "wasmdroid.store:17", "wasmdroid.cpus:x:4"]), { phones: 2, cpus: 12 });
});

test("phonesWarning: two phones of 4 CPUs on 18 cores and 8 GB: none; 8 + 8 + 4 CPUs on 18 cores: the CPU sentence; four phones on 8 GB: the memory sentence; both joined; no deviceMemory: the CPU rule only", () => {
	assert.equal(PHONE_GB, 3);
	assert.equal(phonesWarning({ phones: 2, cpus: 8, cores: 18, memGb: 8 }), null);
	assert.equal(phonesWarning({ phones: 3, cpus: 20, cores: 18, memGb: 16 }), cpusWarning(3, 20, 18));
	assert.equal(phonesWarning({ phones: 4, cpus: 16, cores: 18, memGb: 8 }), memoryWarning(4, 12, 8));
	assert.equal(phonesWarning({ phones: 4, cpus: 20, cores: 18, memGb: 8 }), `${cpusWarning(4, 20, 18)} ${memoryWarning(4, 12, 8)}`);
	assert.equal(phonesWarning({ phones: 4, cpus: 20, cores: 18, memGb: undefined }), cpusWarning(4, 20, 18));
	assert.equal(phonesWarning({ phones: 0, cpus: 0, cores: 1, memGb: 1 }), null);
});
