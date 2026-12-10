// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The wasmdroid session (src/wasmdroid-session.ts): POST /session with the captcha token, the renewal, and a gated
// request that renews once and retries once on a 403.
//
//   node --test web/test/wasmdroid-session.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { fetchGated, refusalHandler, renewSession, renewalDue, sessionTiming, sessionTokens, startSession } from "../src/wasmdroid-session.ts";

const worker = (status: number, body = "") => new Response(body, { status, headers: { "x-wasmdroid": "1" } });
const cloudflare = (status: number) => new Response("over the limit", { status });

test("startSession posts the token as JSON to /session and reads the answer", async () => {
	const seen: Array<{ url: string; init: RequestInit }> = [];
	const f = (async (url: string | URL | Request, init?: RequestInit) => {
		seen.push({ url: String(url), init: init ?? {} });
		return worker(200);
	}) as typeof fetch;
	assert.equal(await startSession("tok", f), "ok");
	assert.equal(seen[0]!.url, "/session");
	assert.equal(seen[0]!.init.method, "POST");
	assert.equal(seen[0]!.init.body, JSON.stringify({ token: "tok" }));
	assert.equal(new Headers(seen[0]!.init.headers).get("content-type"), "application/json");
});
test("startSession maps the answers: 403 forbidden, no marker resting, a throw network", async () => {
	assert.equal(await startSession("t", (async () => worker(403)) as typeof fetch), "forbidden");
	assert.equal(await startSession("t", (async () => cloudflare(429)) as typeof fetch), "resting");
	assert.equal(await startSession("t", (async () => { throw new TypeError("offline"); }) as typeof fetch), "network");
	assert.equal(await startSession("t", (async () => worker(500)) as typeof fetch), "failed");
});
test("renewSession asks for a fresh token and posts it", async () => {
	let posted = "";
	const f = (async (_u: string | URL | Request, init?: RequestInit) => {
		posted = String(init?.body);
		return worker(200);
	}) as typeof fetch;
	assert.equal(await renewSession(async () => "fresh", f), "ok");
	assert.equal(posted, JSON.stringify({ token: "fresh" }));
});

const gated = (answers: Response[]) => {
	let calls = 0;
	const f = (async () => answers[calls++]!) as typeof fetch;
	return { f, calls: () => calls };
};
test("fetchGated: a 403 renews once and retries once", async () => {
	const g = gated([worker(403), worker(200, "data")]);
	let renewed = 0;
	const r = await fetchGated(new URL("https://x.test/files/a"), {}, async () => (renewed++, "ok"), g.f);
	assert.equal(r.status, 200);
	assert.equal(await r.text(), "data");
	assert.equal(renewed, 1);
	assert.equal(g.calls(), 2);
});
test("fetchGated: a second 403 is returned, not retried again", async () => {
	const g = gated([worker(403), worker(403), worker(200)]);
	let renewed = 0;
	const r = await fetchGated(new URL("https://x.test/files/a"), {}, async () => (renewed++, "ok"), g.f);
	assert.equal(r.status, 403);
	assert.equal(renewed, 1);
	assert.equal(g.calls(), 2);
});
test("fetchGated: a resting answer is not retried", async () => {
	const g = gated([cloudflare(403), worker(200)]);
	let renewed = 0;
	const r = await fetchGated(new URL("https://x.test/files/a"), {}, async () => (renewed++, "ok"), g.f);
	assert.equal(r.status, 403);
	assert.equal(renewed, 0);
	assert.equal(g.calls(), 1);
});
test("fetchGated: a renewal that is not ok returns the 403 without a retry", async () => {
	const g = gated([worker(403), worker(200)]);
	const r = await fetchGated(new URL("https://x.test/files/a"), {}, async () => "resting", g.f);
	assert.equal(r.status, 403);
	assert.equal(g.calls(), 1);
});

test("startSession: a failure with no marker is resting only for a 429 or Cloudflare's 1027 page", async () => {
	assert.equal(await startSession("t", (async () => new Response("error code: 1027", { status: 503 })) as typeof fetch), "resting");
	assert.equal(await startSession("t", (async () => new Response("<h1>Bad gateway</h1>", { status: 502 })) as typeof fetch), "failed");
});

test("sessionTiming: 12 hours with 30 minutes to spare; ?renew= seconds scale both", () => {
	assert.deepEqual(sessionTiming(), { lifeMs: 43200000, marginMs: 1800000 });
	const t = sessionTiming(55);
	assert.equal(Math.round(t.lifeMs - t.marginMs), 55000);
	assert.ok(t.lifeMs > 55000 && t.lifeMs < 60000);
});
test("renewalDue: under the margin from the real expiry, by the wall clock", () => {
	const exp = 1_000_000_000_000;
	assert.equal(renewalDue(exp, exp - 3600000, 1800000), false);
	assert.equal(renewalDue(exp, exp - 1800000, 1800000), true);
	assert.equal(renewalDue(exp, exp + 5, 1800000), true);   // a laptop that slept past the expiry
	assert.equal(renewalDue(0, 0, 1800000), true);   // no session yet
});

test("refusalHandler: a 403 renews and says whether to retry; a 429 says the phone is resting and never retries", async () => {
	const calls: string[] = [];
	const h = refusalHandler({ renew: async () => (calls.push("renew"), "ok"), resting: () => calls.push("resting") });
	assert.equal(await h(403), true);
	assert.equal(await h(429), false);
	assert.deepEqual(calls, ["renew", "resting"]);
	const failed = refusalHandler({ renew: async () => "network", resting: () => {} });
	assert.equal(await failed(403), false);
	assert.equal(await refusalHandler({ renew: async () => "ok", resting: () => {} })(500), false);
});

test("sessionTokens: a local run posts the local token, renewals too, and never makes the human check", async () => {
	let made = 0;
	const t = sessionTokens(true, () => { made++; return { token: async () => "real" }; });
	assert.equal(await t.token(), "XXXX.DUMMY.TOKEN.XXXX");
	assert.equal(await t.token(), "XXXX.DUMMY.TOKEN.XXXX");
	assert.equal(made, 0);
});
test("sessionTokens: any other build makes the human check once and takes its tokens", async () => {
	let made = 0;
	const t = sessionTokens(false, () => { made++; return { token: async () => "real" }; });
	assert.equal(await t.token(), "real");
	assert.equal(await t.token(), "real");
	assert.equal(made, 1);
});
