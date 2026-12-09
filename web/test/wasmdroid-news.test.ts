// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for What's new's read state (src/wasmdroid-news.ts): the dot, the stored date and the date's text.
//
//   node --test web/test/wasmdroid-news.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEWS_SEEN_KEY, hasNews, markNewsSeen, newsDate } from "../src/wasmdroid-news.ts";

test("hasNews: unread when nothing is stored, or an older date, or a value that is not a date", () => {
	assert.equal(hasNews(() => null, "2026-12-09"), true);
	assert.equal(hasNews(() => "2026-12-08", "2026-12-09"), true);
	assert.equal(hasNews(() => "abc", "2026-12-09"), true);
	assert.equal(hasNews(() => "2026-12-09", "2026-12-09"), false);
	assert.equal(hasNews(() => "2026-12-10", "2026-12-09"), false);
});

test("hasNews: a refused read shows no dot and does not throw", () => {
	assert.equal(hasNews(() => { throw new Error("denied"); }, "2026-12-09"), false);
});

test("markNewsSeen stores the newest date under wasmdroid.news-seen", () => {
	const got: Array<[string, string]> = [];
	markNewsSeen(() => null, (k, v) => got.push([k, v]), "2026-12-09");
	assert.deepEqual(got, [["wasmdroid.news-seen", "2026-12-09"]]);
	assert.equal(NEWS_SEEN_KEY, "wasmdroid.news-seen");
});

test("markNewsSeen never lowers the stored date, and replaces an older or invalid one", () => {
	const run = (stored: string | null) => {
		const got: Array<[string, string]> = [];
		markNewsSeen(() => stored, (k, v) => got.push([k, v]), "2026-12-09");
		return got;
	};
	assert.deepEqual(run("2026-12-20"), []);
	assert.deepEqual(run("2026-12-09"), []);
	assert.deepEqual(run("2026-12-08"), [["wasmdroid.news-seen", "2026-12-09"]]);
	assert.deepEqual(run(null), [["wasmdroid.news-seen", "2026-12-09"]]);
	assert.deepEqual(run("abc"), [["wasmdroid.news-seen", "2026-12-09"]]);
});

test("markNewsSeen: a refused read writes nothing, a refused write does not throw", () => {
	const got: string[] = [];
	assert.doesNotThrow(() => markNewsSeen(() => { throw new Error("denied"); }, (k) => got.push(k), "2026-12-09"));
	assert.deepEqual(got, []);
	assert.doesNotThrow(() => markNewsSeen(() => null, () => { throw new Error("denied"); }, "2026-12-09"));
});

test("newsDate shows a day, a short English month and the year", () => {
	assert.equal(newsDate("2026-12-09"), "9 Dec 2026");
	assert.equal(newsDate("2026-01-01"), "1 Jan 2026");
});

test("BrandRow names the button NEWS_NEW_LABEL while the dot shows", () => {
	// source text: Node cannot load .tsx
	const src = readFileSync(new URL("../src/components/android/BrandRow.tsx", import.meta.url), "utf8");
	assert.match(src, /NEWS_NEW_LABEL/);
	assert.match(src, /sheet: "whatsnew"/);
});
