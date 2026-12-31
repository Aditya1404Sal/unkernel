// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The wasmdroid visit's download (src/wasmdroid-flow.ts): the missing items into the store, at most three at a time,
// with their bytes summed into one progress; a limit answer in the middle stops it as "resting".
//
//   node --test web/test/wasmdroid-flow.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Refused, TURNSTILE_NORMAL_W, captchaIn, downloadItems, turnstileSize } from "../src/wasmdroid-flow.ts";
import { readFileSync } from "node:fs";
import { memoryStore, type StoreItem } from "../src/wasmdroid-store.ts";

const data = (n: number, fill: number): Uint8Array<ArrayBuffer> => new Uint8Array(new ArrayBuffer(n)).fill(fill);
const itemOf = (key: string, bytes: Uint8Array): StoreItem => ({ key, url: `https://x.test/${key}`, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
const ok = (b: Uint8Array<ArrayBuffer>) => new Response(b, { status: 200, headers: { "x-wasmdroid": "1" } });
const judge = (r: Response) => (r.ok ? "ok" as const : r.headers.get("x-wasmdroid") === "1" ? "failed" as const : "resting" as const);

test("downloadItems stores the missing items, skips the stored ones and sums the progress", async () => {
	const files = [data(100, 1), data(200, 2), data(300, 3)];
	const items = files.map((f, i) => itemOf(`k${i}`, f));
	const store = memoryStore();
	await store.put(items[0]!, new Response(files[0]).body!, () => {});
	const asked: string[] = [];
	const seen: number[] = [];
	await downloadItems(items, store, async (it) => (asked.push(it.key), ok(files[items.indexOf(it)]!)), judge, (got) => seen.push(got), new AbortController().signal);
	assert.deepEqual(asked.sort(), ["k1", "k2"]);
	assert.equal(seen[0], 100, "what is stored counts at once");
	assert.equal(seen.at(-1), 600);
	for (const it of items) assert.equal(await store.has(it), true);
});
test("downloadItems runs at most three downloads at a time", async () => {
	const files = [1, 2, 3, 4, 5].map((n) => data(10, n));
	const items = files.map((f, i) => itemOf(`k${i}`, f));
	let now = 0, peak = 0;
	await downloadItems(items, memoryStore(), async (it) => {
		now++;
		peak = Math.max(peak, now);
		await new Promise((r) => setTimeout(r, 5));
		now--;
		return ok(files[items.indexOf(it)]!);
	}, judge, () => {}, new AbortController().signal);
	assert.equal(peak, 3);
});
test("downloadItems: a limit answer in the middle is Refused resting, and nothing is stored for it", async () => {
	const files = [data(10, 1), data(10, 2)];
	const items = files.map((f, i) => itemOf(`k${i}`, f));
	const store = memoryStore();
	const get = async (it: StoreItem) => (it.key === "k1" ? new Response("over", { status: 429 }) : ok(files[0]!));
	await assert.rejects(downloadItems(items, store, get, judge, () => {}, new AbortController().signal), (e) => e instanceof Refused && e.kind === "resting");
	assert.equal(await store.has(items[1]!), false);
});
test("downloadItems: a failed answer and a network error say which", async () => {
	const items = [itemOf("k0", data(10, 1))];
	const signal = new AbortController().signal;
	await assert.rejects(downloadItems(items, memoryStore(), async () => new Response("", { status: 500, headers: { "x-wasmdroid": "1" } }), judge, () => {}, signal),
		(e) => e instanceof Refused && e.kind === "failed" && /k0/.test(e.message));
	await assert.rejects(downloadItems(items, memoryStore(), async () => { throw new TypeError("offline"); }, judge, () => {}, signal),
		(e) => e instanceof Refused && e.kind === "network");
});
test("downloadItems: an abort stops it with the abort's own error", async () => {
	const items = [itemOf("k0", data(10, 1))];
	const stop = new AbortController();
	stop.abort(new Error("switched"));
	await assert.rejects(downloadItems(items, memoryStore(), async () => ok(data(10, 1)), judge, () => {}, stop.signal), /switched/);
});
test("downloadItems: a range item must answer 206; a 200 means the server ignored Range", async () => {
	const bytes = data(10, 1);
	const item = { ...itemOf("front", bytes), range: { start: 0, end: 10 } };
	await assert.rejects(downloadItems([item], memoryStore(), async () => ok(bytes), judge, () => {}, new AbortController().signal),
		(e) => e instanceof Refused && e.kind === "failed" && /ignored the range/.test(e.message));
	const store = memoryStore();
	await downloadItems([item], store, async () => new Response(bytes, { status: 206, headers: { "x-wasmdroid": "1" } }), judge, () => {}, new AbortController().signal);
	assert.equal(await store.has(item), true);
});

test("turnstileSize: the human check's normal size where its 300 px fit, else the compact one", () => {
	assert.equal(TURNSTILE_NORMAL_W, 300);
	assert.deepEqual([turnstileSize(299), turnstileSize(300), turnstileSize(371), turnstileSize(0)], ["compact", "normal", "normal", "compact"]);
	// captchaIn sizes it to the room of the box's parent (the box itself is not shown while it is empty).
	const flow = readFileSync(new URL("../src/wasmdroid-flow.ts", import.meta.url), "utf8");
	assert.match(flow, /size: turnstileSize\(box\.parentElement\?\.clientWidth \?\? TURNSTILE_NORMAL_W\),/);
});

test("captchaIn: onAsk says when Cloudflare starts and stops asking the person (android.ts: the phone layout's sheet closes, New phone's says why)", async (t) => {
	let opts: Record<string, (x?: string) => void> = {};
	const g = globalThis as { turnstile?: unknown };
	g.turnstile = { render: (_box: unknown, o: Record<string, (x?: string) => void>) => { opts = o; return "w1"; }, reset() {} };
	t.after(() => { delete g.turnstile; });
	const asked: boolean[] = [];
	const check = captchaIn({ parentElement: { clientWidth: 320 } } as unknown as HTMLElement, "made-up-key", (a) => asked.push(a));
	const token = check.token();
	await new Promise((r) => setImmediate(r));
	opts["before-interactive-callback"]!();
	opts["after-interactive-callback"]!();
	opts.callback!("made-up-token");
	assert.equal(await token, "made-up-token");
	assert.deepEqual(asked, [true, false, false], "asks, then no more (the step ended, then the token)");
	assert.match(readFileSync(new URL("../src/android.ts", import.meta.url), "utf8"), /captchaIn\(\$\("ts"\), SITE\.turnstileKey, uiHumanAsks\)/);
	// In the phone layout it closes the open sheet; on a wide page the check is not under a sheet, so nothing closes.
	const ui = await import("../src/android-ui.ts");
	const was = ui.androidUi.get();
	t.after(() => ui.androidUi.set(was));
	const doc = (globalThis as { document?: unknown }).document;
	(globalThis as { document?: unknown }).document = { activeElement: null, getElementById: () => null };
	t.after(() => { (globalThis as { document?: unknown }).document = doc; });
	for (const [layout, want] of [["stack", null], ["wide", "phones"]] as const) {
		ui.androidUi.set((s) => ({ layout, humanAsks: false, bench: { ...s.bench, panel: "phones" } }));
		ui.uiHumanAsks(true);
		assert.deepEqual([ui.androidUi.get().bench.panel, ui.androidUi.get().humanAsks], [want, true], layout);
	}
	ui.uiHumanAsks(false);
	assert.equal(ui.androidUi.get().humanAsks, false);
});

test("captchaIn's ask: a focus in the sheet it closes goes to the sheet's tab bar item (else the stage); a focus elsewhere stays", async (t) => {
	const ui = await import("../src/android-ui.ts");
	const was = ui.androidUi.get();
	t.after(() => ui.androidUi.set(was));
	const focused: string[] = [];
	let active: { closest: (sel: string) => object | null } | null = null;
	const g = globalThis as { document?: unknown };
	const doc = g.document;
	g.document = { get activeElement() { return active; }, getElementById: (id: string) => ({ id, focus: () => focused.push(id) }) };
	t.after(() => { g.document = doc; });
	const inSheet = { closest: (sel: string) => (sel.split(",").map((x) => x.trim()).includes("#android-side") ? {} : null) };
	const outside = { closest: () => null };
	const cases = [
		["in a panel's sheet", "stack", { panel: "phones", bottomOpen: false }, inSheet, ["tabbar-phones"]],
		["in a bottom tab's sheet", "stack", { panel: null, bottomOpen: true, bottom: "logcat" }, inSheet, ["tabbar-debug"]],
		["in a sheet with no item", "stack", { panel: null, bottomOpen: false }, inSheet, ["android-stage"]],
		["elsewhere", "stack", { panel: "files", bottomOpen: false }, outside, []],
		["on a wide page", "wide", { panel: "phones", bottomOpen: false }, inSheet, []],
	] as const;
	for (const [name, layout, bench, a, want] of cases) {
		focused.length = 0;
		active = a;
		ui.androidUi.set((s) => ({ layout, humanAsks: false, bench: { ...s.bench, ...bench } }));
		ui.uiHumanAsks(true);
		assert.deepEqual(focused, want, name);
		assert.equal(ui.androidUi.get().bench.panel, layout === "stack" ? null : bench.panel, name);
	}
	// The check's end moves nothing.
	focused.length = 0;
	ui.uiHumanAsks(false);
	assert.deepEqual(focused, []);
});
