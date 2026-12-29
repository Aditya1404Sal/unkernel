// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the circle while a shared phone arrives (src/shared-circle.ts): which receive stage shows, when the
// base circle shows instead, and what the start block (StartBlock.tsx) and Settings' Delete everything leave out
// while it arrives.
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

test("StartBlock.tsx and Settings: no Start, Delete, Download again, Boot fresh, Retry or report links while a shared phone arrives", () => {
	const src = readFileSync(new URL("../src/components/android/StartBlock.tsx", import.meta.url), "utf8");
	assert.match(src, /const ready = !shared && c\.kind === "ready";/);
	for (const el of ['id="start"', 'id="download-again"', 'id="boot-fresh"', 'id="retry"', "<ReportLinks"]) {
		const at = src.indexOf(el);
		assert.ok(at > 0, el);
		// The element's own line: hidden (or not rendered) under the shared phone's words.
		const line = src.slice(src.lastIndexOf("\n", at), src.indexOf("\n", at));
		assert.match(line, /shared !== null|!shared|!ready/, `${el} is guarded by the shared phone`);
	}
	const settings = readFileSync(new URL("../src/components/android/SettingsPanel.tsx", import.meta.url), "utf8");
	assert.match(settings, /const canDeleteAll = \(s: AndroidUi\) => s\.circle\.kind === "ready" && !sharedCircle\(s\.receive\) && canDelete\(s\.kept\);/);
	assert.match(settings, /\{deletable && <div [^>]*><DeleteAll \/><\/div>\}/, "Delete everything");
});
