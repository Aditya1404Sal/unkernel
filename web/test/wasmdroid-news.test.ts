// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for What's new's read state (src/wasmdroid-news.ts): the sign, the stored date and the date's text; the
// sheet's parts (the release cards, Earlier, a line's subject) and the sign's art (src/wasmdroid-sign.ts).
//
//   node --test web/test/wasmdroid-news.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEWS_SEEN_KEY, hasNews, markNewsSeen, newsDate, newsLede, newsRange, newsSign, splitNews } from "../src/wasmdroid-news.ts";
import { GLYPHS, SIGN_H, bubble } from "../src/wasmdroid-sign.ts";
import { NEWS_NEW_LABEL, WHATS_NEW } from "../src/wasmdroid-text.ts";

test("hasNews: unread when nothing is stored, or an older date, or a value that is not a date", () => {
	assert.equal(hasNews(() => null, "2026-12-09"), true);
	assert.equal(hasNews(() => "2026-12-08", "2026-12-09"), true);
	assert.equal(hasNews(() => "abc", "2026-12-09"), true);
	assert.equal(hasNews(() => "2026-12-09", "2026-12-09"), false);
	assert.equal(hasNews(() => "2026-12-10", "2026-12-09"), false);
});

test("hasNews: a refused read shows no sign and does not throw", () => {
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

test("newsSign: with news, the button's name and the bubble's tag carry the newest version; without news, neither", () => {
	assert.deepEqual(newsSign(true, { date: "2026-12-20", version: "v11", lines: [] }), { label: "What's new: new version v11", tag: "V11" });
	assert.deepEqual(newsSign(true, { date: "2026-12-14", version: "v10.1", lines: [] }), { label: "What's new: new version v10.1", tag: "V10.1" });
	assert.equal(newsSign(false, { date: "2026-12-20", version: "v11", lines: [] }), null);
	// An entry without a version still says there is news.
	assert.deepEqual(newsSign(true, { date: "2026-12-20", lines: [] }), { label: NEWS_NEW_LABEL, tag: "NEW" });
	assert.equal(newsSign(true, WHATS_NEW[0]!)?.label, `What's new: new version ${WHATS_NEW[0]!.version}`);
});

test("BrandRow: the sign and the button's name follow newsSign; the button keeps its label; pressing it reads the news", () => {
	// source text: Node cannot load .tsx
	const src = readFileSync(new URL("../src/components/android/BrandRow.tsx", import.meta.url), "utf8");
	assert.match(src, /const sign = newsSign\(news, WHATS_NEW\[0\]!\);/);
	assert.match(src, /aria-label=\{sign\?\.label\}/);
	assert.match(src, /\{NEWS_LABEL\}\{sign && <NewsSign tag=\{sign\.tag\} \/>\}/);
	assert.match(src, /openedBy\(e\.currentTarget\);\s*openNews\(\);/);
	const ui = readFileSync(new URL("../src/android-ui.ts", import.meta.url), "utf8");
	assert.match(ui, /sheet: "whatsnew", news: false \}\)\);\s*markNewsSeen\(/);
	assert.ok(!src.includes("android-news-dot"), "the sign replaces the dot");
	const sign = readFileSync(new URL("../src/components/android/NewsSign.tsx", import.meta.url), "utf8");
	assert.match(sign, /<svg className="news-sign"[^>]*aria-hidden="true"/);
	// Out of the flow and pressed through; still and winking with reduced motion.
	const css = readFileSync(new URL("../src/android.css", import.meta.url), "utf8");
	assert.match(css, /\.news-sign \{[^}]*position: absolute;[^}]*pointer-events: none;/);
	// The rise lands on whole art pixels: 15 art px in 5 steps.
	assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*(\/\*[^*]*\*\/\s*)?\.news-sign-head \{ animation: news-rise \.6s steps\(5, end\)/);
	assert.match(css, /@keyframes news-rise \{ from \{ transform: translateY\(15px\); \}/);
	assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.news-eyes-open \{ opacity: 0; \} \.news-eyes-wink \{ opacity: 1; \} \}/);
});

test("splitNews: the release cards are the newest entry and every entry with a version; Earlier holds exactly the rest", () => {
	const { cards, earlier } = splitNews(WHATS_NEW);
	assert.equal(cards[0], WHATS_NEW[0]);
	assert.deepEqual(earlier, WHATS_NEW.filter((e) => !e.version));
	assert.deepEqual(cards.slice(1), WHATS_NEW.slice(1).filter((e) => e.version));
	assert.equal(cards.length + earlier.length, WHATS_NEW.length);
	const one = { date: "2026-12-01", lines: [] };
	assert.deepEqual(splitNews([one]), { cards: [one], earlier: [] });
});

test("newsLede splits a line at its first colon-space, for a short subject only; newsRange spans the oldest to the newest day", () => {
	assert.deepEqual(newsLede("Debug: the panel shows the crashes"), ["Debug", ": the panel shows the crashes"]);
	assert.deepEqual(newsLede("No subject here"), ["", "No subject here"]);
	assert.deepEqual(newsLede(": starts with one"), ["", ": starts with one"]);
	assert.equal(newsRange([{ date: "2026-12-11", lines: [] }, { date: "2026-12-06", lines: [] }]), "6 Dec 2026 – 11 Dec 2026");
	assert.equal(newsRange([]), "");
});

test("the bubble draws every version's tag in its font, within the sign's height", () => {
	for (const e of WHATS_NEW) {
		if (!e.version) continue;
		const tag = e.version.toUpperCase();
		for (const c of tag) assert.ok(GLYPHS[c], `glyph for ${c} (${tag})`);
		const b = bubble(tag);
		assert.equal(b.headX, tag.length * 6 - 1 + 7);
		for (const [, d] of b.art) for (const m of d.matchAll(/M(\d+) (\d+)/g)) assert.ok(Number(m[2]) < SIGN_H, `${tag}: row ${m[2]}`);
	}
	for (const g of Object.values(GLYPHS)) assert.match(g, /^([.#]{5}\|){6}[.#]{5}$/);
});

test("news: the v13.1 entry names the panels to drag, the rows, Settings' place and Install APK in plain words; the button names v13.1", () => {
	const entry = WHATS_NEW[0]!;
	assert.equal(entry.version, "v13.1");
	const text = entry.lines.join(" ");
	for (const part of [/drag[^.]*panel[^.]*wider or taller/i, /This phone[^.]*rows/i, /Settings[^.]*under Internet/i, /Install APK is larger[^.]*download sign/i]) assert.match(text, part);
	assert.doesNotMatch(text, /\b(rail|palette|viewport|breakpoint|UI)\b/i);
	// True in both layouts: the handles and the strip are a wide screen's, the keys need the edge selected first, and
	// Install APK says where it is in each.
	const line = (re: RegExp) => entry.lines.find((l) => re.test(l)) ?? "";
	assert.match(line(/drag/), /^Panels: on a wide screen, drag /);
	assert.match(line(/arrow keys/), /select the edge[^.]*Tab[^.]*arrow keys/);
	assert.match(line(/strip on the left/), /^On a wide screen, Settings /);
	assert.match(line(/Install APK/), /beside What's new at the top on a wide screen, and the icon at the top right on a phone\.$/);
	assert.equal(newsSign(true, entry)?.label, "What's new: new version v13.1");
});

test("news: the v13 entry names the workbench, the panels, the command list and the phone layout in plain words", () => {
	const entry = WHATS_NEW.find((e) => e.version === "v13")!;
	assert.equal(entry.version, "v13");
	const text = entry.lines.join(" ");
	for (const part of [/workbench/i, /\bpanels\b/i, /command list/i, /phone layout/i]) assert.match(text, part);
	// The page's inner names are not words for a visitor.
	assert.doesNotMatch(text, /\b(rail|palette|viewport|breakpoint|UI)\b/i);
});
