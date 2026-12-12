// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the circle while a shared phone arrives (src/shared-circle.ts): which receive stage shows, when the
// base circle shows instead, and what Circle.tsx leaves out under the shared ring.
//
//   node --test web/test/shared-circle.test.ts
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { sharedCircle } from "../src/shared-circle.ts";

test("sharedCircle: each receive stage shows its own circle", () => {
	assert.deepEqual(sharedCircle({ stage: "joining" }), { kind: "joining" });
	assert.deepEqual(sharedCircle({ stage: "words", words: ["apple", "river"] }), { kind: "words" });
	assert.deepEqual(sharedCircle({ stage: "receiving", n: 10e6, total: 40e6, via: "direct" }), { kind: "receiving", n: 10e6, total: 40e6 });
});

test("sharedCircle: an ended receive, or none, leaves the base circle", () => {
	assert.equal(sharedCircle({ stage: "ended", text: "The sender cancelled the share." }), null);
	assert.equal(sharedCircle(null), null);
});

test("Circle.tsx: no Start, Delete, Download again, Boot fresh, Retry or report links under the shared ring", () => {
	const src = readFileSync(new URL("../src/components/android/Circle.tsx", import.meta.url), "utf8");
	for (const el of ['id="start"', 'id="delete"', 'id="download-again"', 'id="boot-fresh"', 'id="retry"', "<ReportLinks"]) {
		const at = src.indexOf(el);
		assert.ok(at > 0, el);
		// The circle's child that holds it: from its opening brace (three tabs in) to the element.
		const child = src.slice(src.lastIndexOf("\n\t\t\t{", at), at);
		assert.ok(child.includes("!shared"), `${el} is guarded by !shared`);
	}
});
