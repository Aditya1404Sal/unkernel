// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the circle while a shared phone arrives (src/shared-circle.ts): which receive stage shows, and when
// the base circle shows instead.
//
//   node --test web/test/shared-circle.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { sharedCircle } from "../src/shared-circle.ts";
import type { Circle } from "../src/wasmdroid-visit.ts";

const ready: Circle = { kind: "ready" };

test("sharedCircle: each receive stage shows its own circle, over any base circle", () => {
	for (const base of [ready, { kind: "downloading", got: 1, total: 2 }, { kind: "failed", text: "x" }] as Circle[]) {
		assert.deepEqual(sharedCircle(base, { stage: "joining" }), { kind: "joining" });
		assert.deepEqual(sharedCircle(base, { stage: "words", words: ["apple", "river"] }), { kind: "words" });
		assert.deepEqual(sharedCircle(base, { stage: "receiving", n: 10e6, total: 40e6, via: "direct" }), { kind: "receiving", n: 10e6, total: 40e6 });
	}
});

test("sharedCircle: received shows only while the base circle is ready or starting", () => {
	assert.deepEqual(sharedCircle(ready, { stage: "received" }), { kind: "received" });
	assert.deepEqual(sharedCircle({ kind: "starting" }, { stage: "received" }), { kind: "received" });
	assert.equal(sharedCircle({ kind: "downloading", got: 1, total: 2 }, { stage: "received" }), null);
	assert.equal(sharedCircle({ kind: "failed", text: "The download stopped: network" }, { stage: "received" }), null);
});

test("sharedCircle: an ended receive, or none, leaves the base circle", () => {
	assert.equal(sharedCircle(ready, { stage: "ended", text: "The sender cancelled the share." }), null);
	assert.equal(sharedCircle(ready, null), null);
});
