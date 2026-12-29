// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the made-up phone names and the name rule (src/phone-names.ts).
//
//   node --test web/test/phone-names.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { NAME_WORDS_A, NAME_WORDS_B, NAME_MAX, cleanName, madeUpName, nameForFile, nameProblem, nameSaver, sameName, uniqueName } from "../src/phone-names.ts";
import { nameTaken } from "../src/wasmdroid-text.ts";

const fixed = (a: number, b: number, n: number) => (x: Uint32Array<ArrayBuffer>) => {
	x[0] = a;
	x[1] = b;
	x[2] = n;
	return x;
};

test("madeUpName: two words from the lists and a two-digit number 01–99, from the randomness given", () => {
	assert.equal(NAME_WORDS_A.length, 24);
	assert.equal(NAME_WORDS_B.length, 24);
	assert.equal(madeUpName([], fixed(0, 0, 0)), "hallowing-woods-01");
	assert.equal(madeUpName([], fixed(25, 25, 98)), "quiet-river-99");
	for (let i = 0; i < 200; i++) {
		const m = /^([a-z]+)-([a-z]+)-(\d\d)$/.exec(madeUpName([]));
		assert.ok(m && NAME_WORDS_A.includes(m[1] ?? "") && NAME_WORDS_B.includes(m[2] ?? "") && Number(m[3]) >= 1 && Number(m[3]) <= 99);
	}
});

test("madeUpName: the number is n % 99 + 1: 99 gives 01, 197 gives 99, the largest n 04", () => {
	assert.equal(madeUpName([], fixed(0, 0, 99)), "hallowing-woods-01");
	assert.equal(madeUpName([], fixed(0, 0, 197)), "hallowing-woods-99");
	assert.equal(madeUpName([], fixed(0, 0, 0xffffffff)), "hallowing-woods-04");
});

test("the name rule: underscores pass, alone or within a name", () => {
	for (const ok of ["game_host", "_", "a_b-c d"]) {
		assert.deepEqual(nameProblem(ok, "17", []), { name: ok }, ok);
		assert.equal(cleanName(ok), ok);
	}
});

test("madeUpName: never a taken name, compared ignoring case", () => {
	let calls = 0;
	const rand = (x: Uint32Array<ArrayBuffer>) => {
		x[0] = 0;
		x[1] = 0;
		x[2] = calls++;
		return x;
	};
	assert.equal(madeUpName(["Hallowing-Woods-01", "hallowing-woods-02"], rand), "hallowing-woods-03");
});

test("nameProblem: trims outer spaces; empty, 41 characters, \"a/b\", \"<x>\" and an emoji break the rule; names in many scripts pass", () => {
	assert.deepEqual(nameProblem("  game host  ", "17", []), { name: "game host" });
	for (const bad of ["", "   ", "a".repeat(41), "a/b", "<x>", "hi 😀"]) assert.deepEqual(nameProblem(bad, "17", []), { rule: true }, bad);
	assert.deepEqual(nameProblem("a".repeat(40), "17", []), { name: "a".repeat(40) });
	for (const ok of ["Müller", "名前", "game host", "हिन्दी", "தமிழ்"]) assert.deepEqual(nameProblem(ok, "17", []), { name: ok }, ok);
});

test("nameProblem: a taken name, in any case, gives the sentence for that version", () => {
	assert.deepEqual(nameProblem("Game Host", "16", ["game host"]), { taken: nameTaken("16") });
});

test("sameName trims and ignores case", () => {
	assert.ok(sameName(" Abc ", "aBC"));
	assert.ok(!sameName("a", "b"));
});

test("uniqueName: a taken name gets -2, then -3; a 40-character name is cut to fit", () => {
	assert.equal(uniqueName("x", []), "x");
	assert.equal(uniqueName("x", ["X"]), "x-2");
	assert.equal(uniqueName("x", ["x", "x-2"]), "x-3");
	const long = "a".repeat(NAME_MAX);
	const r = uniqueName(long, [long]);
	assert.equal(r, "a".repeat(38) + "-2");
	assert.equal(uniqueName(long, [long, r]), "a".repeat(38) + "-3");
});

test("cleanName: a non-string, an empty or a rule-breaking name is null", () => {
	assert.equal(cleanName(5), null);
	assert.equal(cleanName(null), null);
	assert.equal(cleanName("  "), null);
	assert.equal(cleanName("a/b"), null);
	assert.equal(cleanName(" ok name "), "ok name");
});

test("nameForFile: \"game host\" is game-host", () => {
	assert.equal(nameForFile("game host"), "game-host");
});

test("nameSaver: one Save at a time; the same name ends, a broken or taken name goes back to the field, a refusal is said", async () => {
	const asked: string[] = [];
	const save = nameSaver();
	const rename = async (n: string) => (asked.push(n), null);
	assert.deepEqual(await save(nameProblem("river", "17", []), "river", rename), { kind: "end" }, "the same name: nothing to rename");
	assert.deepEqual(await save(nameProblem("bad/name", "17", []), "river", rename), { kind: "field" }, "the rule");
	assert.deepEqual(await save(nameProblem("Lake", "17", ["lake"]), "river", rename), { kind: "field" }, "taken");
	assert.deepEqual(asked, []);
	assert.deepEqual(await save(nameProblem(" lake ", "17", []), "river", rename), { kind: "end" });
	assert.deepEqual(asked, ["lake"], "the trimmed name");
	assert.deepEqual(await save(nameProblem("lake", "17", []), "river", async () => "the other tab said no"), { kind: "why", why: "the other tab said no" });
	// While a rename runs, another Save does nothing; once it ends, the next one runs.
	let done!: (why: string | null) => void;
	const first = save(nameProblem("pond", "17", []), "river", () => new Promise((r) => { done = r; }));
	assert.deepEqual(await save(nameProblem("pond", "17", []), "river", rename), { kind: "busy" });
	done(null);
	assert.deepEqual(await first, { kind: "end" });
	assert.deepEqual(await save(nameProblem("pond", "17", []), "river", rename), { kind: "end" });
	assert.deepEqual(asked, ["lake", "pond"]);
	// A rename that throws frees the next Save.
	await assert.rejects(save(nameProblem("brook", "17", []), "river", async () => { throw new Error("x"); }));
	assert.deepEqual(await save(nameProblem("brook", "17", []), "river", rename), { kind: "end" });
});
