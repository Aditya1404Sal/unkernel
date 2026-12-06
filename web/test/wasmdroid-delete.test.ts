// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The flag a reload carries and the outcome rules of wasmdroid's delete (src/wasmdroid-delete.ts).
//
//   node --test web/test/wasmdroid-delete.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { KEPT_KEYS, NEXT_KEY, deletePathOutcome, reloadFor, takeNext } from "../src/wasmdroid-delete.ts";
import { START_MARK } from "../src/wasmdroid-report.ts";

const mapStorage = (m = new Map<string, string>()) => ({
	m,
	getItem: (k: string) => m.get(k) ?? null,
	setItem: (k: string, v: string) => void m.set(k, v),
	removeItem: (k: string) => void m.delete(k),
});
const throwing = () => { throw new Error("refused"); };

test("takeNext: gives delete or start once, then null", () => {
	const s = mapStorage(new Map([[NEXT_KEY, "delete"]]));
	assert.equal(takeNext(s), "delete");
	assert.equal(takeNext(s), null);
});

test("takeNext: any other value is removed and gives null", () => {
	const s = mapStorage(new Map([[NEXT_KEY, "wipe"]]));
	assert.equal(takeNext(s), null);
	assert.equal(s.m.has(NEXT_KEY), false);
});

test("takeNext: a storage that throws gives null", () => {
	assert.equal(takeNext({ getItem: throwing, removeItem: throwing }), null);
});

test("reloadFor: sets the flag, removes the crash mark, reloads", () => {
	const session = mapStorage();
	const local = mapStorage(new Map([[START_MARK, "1"]]));
	let reloads = 0;
	assert.equal(reloadFor("start", session, local, () => void reloads++), true);
	assert.equal(session.m.get(NEXT_KEY), "start");
	assert.equal(local.m.has(START_MARK), false);
	assert.equal(reloads, 1);
});

test("reloadFor: a session storage that refuses the write does not reload", () => {
	let reloads = 0;
	assert.equal(reloadFor("delete", { setItem: throwing }, mapStorage(), () => void reloads++), false);
	assert.equal(reloads, 0);
});

test("KEPT_KEYS: the page's own keys", () => {
	assert.deepEqual(KEPT_KEYS, ["wasmdroid.res", "kw.android-cpus", "kw.theme", "wasmdroid.starting"]);
});

test("deletePathOutcome: another tab's lock deletes nothing", () => {
	assert.deepEqual(deletePathOutcome("refused", null), { kind: "other-tab" });
	assert.deepEqual(deletePathOutcome("held", { ok: true }), { kind: "deleted" });
	assert.deepEqual(deletePathOutcome("held", { ok: false, why: "busy" }), { kind: "failed", why: "busy" });
});
