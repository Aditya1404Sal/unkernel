// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the AI set-up mark (src/agent-setup.ts) without a DOM: read as set only when it is "1", and storage that
// refuses a read or a write does not throw.
//
//   node --test web/test/agent-setup.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { AI_SETUP_KEY, markSetUp, setUpSeen } from "../src/agent-setup.ts";

test("set-up mark: read as set only when it is \"1\", and a throwing storage reads as not set", () => {
	assert.equal(AI_SETUP_KEY, "wasmdroid.ai-set-up");
	assert.equal(setUpSeen((k) => (k === AI_SETUP_KEY ? "1" : null)), true);
	assert.equal(setUpSeen(() => null), false);
	assert.equal(setUpSeen(() => "yes"), false);
	assert.equal(setUpSeen(() => { throw new Error("blocked"); }), false);
});

test("set-up mark: written as \"1\", and a refused write does not throw", () => {
	const got: string[] = [];
	markSetUp((k, v) => got.push(`${k}=${v}`));
	assert.deepEqual(got, ["wasmdroid.ai-set-up=1"]);
	assert.doesNotThrow(() => markSetUp(() => { throw new Error("quota"); }));
});
