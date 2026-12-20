// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for wasmdroid.dev's failure report helpers (src/wasmdroid-report.ts).
//
//   node --test web/test/wasmdroid-report.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSavedGpu, capsetDiffs, coversOutcome, gpuOk, inFrame, isBrave, memoHeaders, pageHeaders, type ReportFacts, reportLinks, reportText, START_MARK, staleStart, startMarkOf } from "../src/wasmdroid-report.ts";

const saved = { build: "b1", profile: 2, capset1: "00ff", capset2: "0a" };

test("parseSavedGpu: valid round-trips, anything else is null", () => {
	assert.deepEqual(parseSavedGpu(saved), saved);
	assert.equal(parseSavedGpu(null), null);
	assert.equal(parseSavedGpu("<html>"), null);
	assert.equal(parseSavedGpu({}), null);
	assert.equal(parseSavedGpu({ build: "b", profile: 1, capset1: "00" }), null);
	assert.equal(parseSavedGpu({ ...saved, capset1: "abc" }), null);
	assert.equal(parseSavedGpu({ ...saved, capset2: "zz" }), null);
	assert.equal(parseSavedGpu({ ...saved, profile: "1" }), null);
});

test("gpuOk: false only when a cover is false", () => {
	assert.equal(gpuOk(null), true);
	assert.equal(gpuOk({ renderer: "x", error: "e" }), true);
	assert.equal(gpuOk({ renderer: "x", covers: { 1: true, 2: true } }), true);
	assert.equal(gpuOk({ renderer: "x", covers: { 1: true, 2: false } }), false);
});

test("capsetDiffs", () => {
	const a = new Uint8Array(16);
	assert.deepEqual(capsetDiffs(1, a, new Uint8Array(16)), []);
	const s = new Uint8Array(16);
	s[12] = 0x10;
	assert.deepEqual(capsetDiffs(1, s, new Uint8Array(16)), ["1:3 0x10->0x0"]);
	const many = new Uint8Array(80).fill(1);
	assert.equal(capsetDiffs(2, many, new Uint8Array(80)).length, 12);
	const short = new Uint8Array(8).fill(0);
	short[4] = 1;
	assert.deepEqual(capsetDiffs(1, short, new Uint8Array(4)), ["1:1 0x1->0x0"]);
});

const facts: ReportFacts = { what: "boot failed", page: "p1", renderer: "R", ua: "UA", screen: "10x10", time: "t" };

test("reportText: ordered keys, absent skipped, cut", () => {
	const t = reportText({ ...facts, cores: 8, gpu: { renderer: "R", covers: { 1: true, 2: false }, diffs: ["1:3 0x10->0x0", "1:4 0x1->0x2"] } });
	assert.deepEqual(t.split("\n").map((l) => l.split(":")[0]), ["what", "page", "renderer", "gpu", "browser", "cores", "screen", "time"]);
	assert.match(t, /gpu: R; covers 1 true 2 false; 1:3 0x10->0x0, 1:4 0x1->0x2/);
	assert.match(reportText({ ...facts, gpu: { renderer: "R", error: "boom" } }), /gpu: R; check failed: boom/);
	const long = reportText({ ...facts, ua: "x".repeat(5000) });
	assert.ok(long.length <= 1800);
	assert.ok(long.endsWith("…"));
});

test("reportLinks", () => {
	const l = reportLinks(facts, "contact@wasmdroid.dev");
	new URL(l.mailto);
	const g = new URL(l.gmail);
	assert.ok(l.mailto.startsWith("mailto:contact@wasmdroid.dev?subject="));
	assert.equal(g.searchParams.get("body"), reportText(facts));
	const big = reportLinks({ ...facts, what: "w".repeat(200), ua: "x".repeat(5000) }, "contact@wasmdroid.dev");
	new URL(big.mailto);
	assert.equal(new URL(big.gmail).searchParams.get("su"), "wasmdroid report: " + "w".repeat(60));
});

test("staleStart", () => {
	const now = 1e12;
	const h = 3600e3;
	const mark = (t: number) => JSON.stringify({ time: t, stage: "s" });
	assert.deepEqual(staleStart(mark(now - h), now), { time: now - h, stage: "s" });
	assert.equal(staleStart(mark(now - 25 * h), now), null);
	assert.equal(staleStart(mark(now + h), now), null);
	assert.equal(staleStart("garbage", now), null);
	assert.equal(staleStart(null, now), null);
	assert.equal(staleStart("{}", now), null);
	assert.equal(staleStart('{"time":"x","stage":"s"}', now), null);
});

test("startMarkOf: each number its own key; START_MARK unchanged; staleStart reads a mark with its phone", () => {
	assert.equal(START_MARK, "wasmdroid.starting", "/v10/'s key");
	assert.equal(startMarkOf(0), "wasmdroid.starting:0");
	assert.equal(startMarkOf(7), "wasmdroid.starting:7");
	assert.notEqual(startMarkOf(0), START_MARK);
	const now = 1e12;
	const mark = JSON.stringify({ time: now - 60e3, stage: "restore", phone: "3f9c0a7d5e21b864" });
	assert.deepEqual(staleStart(mark, now), { time: now - 60e3, stage: "restore", phone: "3f9c0a7d5e21b864" });
	// /v10/'s mark has none; a phone that is no string is left out.
	assert.deepEqual(staleStart(JSON.stringify({ time: now - 60e3, stage: "s", phone: 3 }), now), { time: now - 60e3, stage: "s" });
});

test("reportText: no trailing separator on a gpu line without diffs", () => {
	const t = reportText({ ...facts, gpu: { renderer: "R", covers: { 1: true, 2: true } } });
	assert.match(t, /gpu: R; covers 1 true 2 true$/m);
});

test("coversOutcome: 1 covered, 0 not covered, negative is an error", () => {
	assert.deepEqual(coversOutcome(1, 1), { covered: true });
	assert.deepEqual(coversOutcome(2, 0), { covered: false });
	assert.deepEqual(coversOutcome(2, -22), { error: "covers(2) failed: -22" });
});

test("isBrave: navigator.brave, or the renderer string Brave gives with Shields up", () => {
	assert.equal(isBrave({ brave: {} }, "ANGLE (Intel, Intel(R) UHD Graphics 630)"), true);
	assert.equal(isBrave({}, "Brave"), true);
	assert.equal(isBrave({}, "ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)"), false);
	assert.equal(isBrave({}, undefined), false);
});

test("reportText: the relay line says whose relay, never an address", () => {
	const text = reportText({ what: "x", page: "https://wasmdroid.dev/", ua: "UA", screen: "1x1@1", time: "t", set: "/lineage/v6/1080/set.json", relay: "own (a server)" });
	assert.match(text, /\nset: \/lineage\/v6\/1080\/set\.json\nrelay: own \(a server\)\n/);
});

const iso: ReportFacts = { what: "w", page: "https://wasmdroid.dev/", secure: true, isolated: false, framed: false, headers: "coop same-origin, coep require-corp", ua: "UA", screen: "1x1@1", time: "t" };

test("reportText: the four page facts come right after page", () => {
	const lines = reportText(iso).split("\n");
	assert.deepEqual(lines.map((l) => l.slice(0, l.indexOf(":"))), ["what", "page", "secure", "isolated", "framed", "headers", "browser", "screen", "time"]);
	for (const l of ["secure: true", "isolated: false", "framed: false", "headers: coop same-origin, coep require-corp"]) assert.ok(lines.includes(l), l);
});

test("reportText: the four facts survive the cut", () => {
	const text = reportText({ ...iso, ua: "x".repeat(5000) });
	for (const l of ["secure: true", "isolated: false", "framed: false", "headers: coop same-origin, coep require-corp"]) assert.ok(text.split("\n").includes(l), l);
});

test("reportText: a 5,000-character what or headers keeps the four facts", () => {
	for (const f of [{ ...iso, what: "Android did not start: " + "x".repeat(5000) }, { ...iso, headers: "unknown (" + "y".repeat(5000) + ")" }, { ...iso, what: "w".repeat(5000), page: "p".repeat(5000) }]) {
		const lines = reportText(f).split("\n");
		assert.ok(reportText(f).length <= 1800);
		for (const k of ["secure: true", "isolated: false", "framed: false"]) assert.ok(lines.includes(k), k);
		assert.ok(lines.some((l) => l.startsWith("headers: ")));
		assert.ok(lines.some((l) => l.startsWith("browser: ")));
	}
});

test("reportText and reportLinks: a cut never leaves half an emoji", () => {
	const f = { ...iso, what: "a".repeat(598) + "😀" + "b".repeat(100) };
	assert.doesNotThrow(() => reportLinks(f, "a@b.c"));
	assert.doesNotThrow(() => reportLinks({ ...iso, ua: "u".repeat(1000) + "😀".repeat(500) }, "a@b.c"));
	assert.doesNotThrow(() => reportLinks({ ...iso, what: "a".repeat(59) + "😀" }, "a@b.c"));
	const t = reportText({ ...iso, ua: "x".repeat(1799 - 80) + "😀".repeat(100) });
	assert.ok(t.endsWith("…") && !/[\ud800-\udbff]…$/.test(t));
	assert.doesNotThrow(() => encodeURIComponent(t));
});

test("reportLinks: the mail text carries the four facts", () => {
	const { mailto, gmail } = reportLinks(iso, "a@b.c");
	const bodies = [new URL(mailto).searchParams.get("body"), new URL(gmail).searchParams.get("body")];
	for (const b of bodies) {
		assert.match(b!, /isolated: false/);
		assert.match(b!, /headers: coop same-origin, coep require-corp/);
	}
});

test("inFrame: top is self or not", () => {
	const w = { self: {}, top: null as unknown };
	w.top = w.self;
	assert.equal(inFrame(w), false);
	assert.equal(inFrame({ self: {}, top: {} }), true);
	assert.equal(inFrame({ self: {}, top: null }), true);
});

test("pageHeaders: both headers", async () => {
	const calls: [string, RequestInit][] = [];
	const get = async (u: string, i: RequestInit) => {
		calls.push([u, i]);
		return new Response(null, { status: 200, headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } });
	};
	assert.equal(await pageHeaders(get, "https://x/p"), "coop same-origin, coep require-corp");
	assert.equal(calls.length, 1);
	assert.equal(calls[0]?.[0], "https://x/p");
	assert.equal(calls[0]?.[1].method, "HEAD");
	assert.equal(calls[0]?.[1].cache, "no-store");
});

test("pageHeaders: a missing header is none, another status is named", async () => {
	const get = async () => new Response(null, { status: 404, headers: { "Cross-Origin-Opener-Policy": "same-origin" } });
	assert.equal(await pageHeaders(get, "https://x/p"), "coop same-origin, coep none (HTTP 404)");
});

test("pageHeaders: an empty header value is none", async () => {
	const get = async () => new Response(null, { status: 200, headers: { "Cross-Origin-Opener-Policy": "", "Cross-Origin-Embedder-Policy": "require-corp" } });
	assert.equal(await pageHeaders(get, "https://x/p"), "coop none, coep require-corp");
});

test("pageHeaders: a throw in the answer is unknown at once, a timeout aborts the request", async () => {
	const bad = async () => ({ status: 200, get headers(): Headers { throw new Error("odd"); } }) as unknown as Response;
	assert.equal(await pageHeaders(bad, "https://x/p", 5000), "unknown (odd)");
	let signal: AbortSignal | undefined;
	assert.equal(await pageHeaders((_u, i) => { signal = i.signal ?? undefined; return new Promise<Response>(() => {}); }, "https://x/p", 20), "unknown (no answer in 20 ms)");
	assert.equal(signal?.aborted, true);
});

test("memoHeaders: an answer is kept, an unknown is asked again", async () => {
	const answers = ["unknown (Failed to fetch)", "coop none, coep none", "never"];
	let n = 0;
	const seen = memoHeaders(async () => answers[n++]!);
	assert.equal(await seen(), "unknown (Failed to fetch)");
	await Promise.resolve();
	assert.equal(await seen(), "coop none, coep none");
	assert.equal(await seen(), "coop none, coep none");
	assert.equal(n, 2);
	const both = memoHeaders(async () => answers[n++ % 2]!);
	const [a, b] = [both(), both()];
	assert.equal(a, b);
});

test("pageHeaders: a failed request", async () => {
	assert.equal(await pageHeaders(async () => { throw new TypeError("Failed to fetch"); }, "https://x/p"), "unknown (Failed to fetch)");
});

test("pageHeaders: no answer", async () => {
	const t = Date.now();
	assert.equal(await pageHeaders(() => new Promise<Response>(() => {}), "https://x/p", 20), "unknown (no answer in 20 ms)");
	assert.ok(Date.now() - t < 1000);
});

test("android.ts gives every report the page facts", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	for (const s of ["secure: isSecureContext", "isolated: crossOriginIsolated", "framed: inFrame(window)", "pageHeaders(", "PAGE.origin + PAGE.pathname"]) assert.ok(src.includes(s), s);
	assert.equal(/reportFacts\([^,()]*(\([^()]*\))?[^,()]*\)/.test(src.replace(/function reportFacts\([^)]*\)/, "")), false);
});
